const mongoose = require('mongoose');
const crypto = require('crypto');
const { v4: uuidv4 } = require('uuid');
const VehicleTag = require('./models/vehicleTag.model');
const VehicleTagUser = require('./models/vehicleTagUser.model');
const notificationService = require('../notification/notification.service');
const VehicleTagActivationToken = require('./models/vehicleTagActivationToken.model');
const VehicleTagMessage = require('./models/vehicleTagMessage.model');
const VirtualCall = require('./models/virtualCall.model');
// const { generateQrImage } = require('../../utility/qr.util');
const { generateQrImage } = require('../../utility/qrsticker.utils');
const { encryptPhone } = require('../../utility/util');
const securityUtil = require('../../utility/security.util');
const config = require('../../config/environment');
const UserModel = require('../user/user.model');
const OTP_TTL_MINUTES = config.notification.otpTtlMinutes || 10;
const MAX_BULK_COUNT = 2000;
// No look-alike characters (0/o, 1/l/i) so an ID can be read out or typed from the printed sticker
const ID_ALPHABET = '23456789abcdefghjkmnpqrstuvwxyz';
const newShortCode = () => Array.from(crypto.randomBytes(8), (b) => ID_ALPHABET[b % ID_ALPHABET.length]).join('');
const uniqueShortCodes = async (n) => {
    const codes = new Set();
    while (codes.size < n) {
        const batch = new Set();
        while (batch.size < n - codes.size) { const c = newShortCode(); if (!codes.has(c)) batch.add(c); }
        const taken = await VehicleTag.find({ shortCode: { $in: [...batch] } }).select('shortCode').lean();
        const takenSet = new Set(taken.map((t) => t.shortCode));
        batch.forEach((c) => { if (!takenSet.has(c)) codes.add(c); });
    }
    return [...codes];
};
const { SaleCreateForAffiliate } = require('../vehicletagSale/vehicletagSale.service');

// ==================== Tag Management ====================

exports.generateBulk = async (body, user) => {
    try {
        const { count, batchName, metadata , assignedTo, nfc } = body;
        const generatedBy = user._id;

        if (!Number.isInteger(count) || count <= 0) {
            throw new Error('Count must be a positive integer');
        }

        if (count > MAX_BULK_COUNT) {
            throw new Error(`You can generate up to ${MAX_BULK_COUNT} tags in a single batch`);
        }

        const session = await mongoose.startSession();
        let transactionCommitted = false;
        try {
            session.startTransaction();

            const shortCodes = await uniqueShortCodes(count);
            let codeIndex = 0;
            const createIdentifiers = async () => {
                const tagId = uuidv4();
                const shortCode = shortCodes[codeIndex++];
                const baseUrl = (config.publicBaseUrl || '').replace(/\/$/, '');
                const shortUrl = `${baseUrl}/r/${shortCode}`;
                const { qrUrl, stickerUrl } = await generateQrImage({ shortCode, targetUrl: shortUrl });

                return {
                    tagId,
                    shortCode,
                    shortUrl,
                    qrUrl,
                    stickerUrl: stickerUrl || qrUrl, // Use stickerUrl if available, fallback to qrUrl
                };
            };

            const docs = await Promise.all(
                Array.from({ length: count }).map(async () => {
                    const identifiers = await createIdentifiers();
                    return {
                        ...identifiers,
                        status: assignedTo ? 'assigned' : 'generated',
                        batchName: batchName || `batch-${new Date().toISOString().slice(0, 10)}`,
                        generatedBy: generatedBy || null,
                        assignedTo: assignedTo || null,
                        nfc: !!nfc,
                        metadata: metadata || {},
                    };
                })
            );

            const result = await VehicleTag.insertMany(docs, { session });
            await session.commitTransaction();
            transactionCommitted = true;
            return result;
        } catch (error) {
            if (!transactionCommitted) {
                await session.abortTransaction();
            }
            throw error;
        } finally {
            session.endSession();
        }
    } catch (error) {
        throw new Error(error.message);
    }
};

exports.list = async (query, user) => {
    try {
        const { status, search, batchName, page = 1, limit = 25 } = query;

        const queryObj = {};
        // A vendor (Affiliate) only ever sees the stickers assigned to them
        if (user && user.role === 'Affiliate') {
            queryObj.assignedTo = user._id;
        }
        if (status) {
            queryObj.status = status;
        }
        if (batchName) {
            queryObj.batchName = batchName;
        }
        if (search) {
            queryObj.$or = [
                { tagId: { $regex: search, $options: 'i' } },
                { shortCode: { $regex: search, $options: 'i' } },
            ];
        }

        const skip = (page - 1) * limit;
        const [items, total] = await Promise.all([
            VehicleTag.find(queryObj)
                .sort({ createdAt: -1 })
                .skip(skip)
                .limit(parseInt(limit, 10))
                .populate('assignedTo')
                .populate('ownerAssignedTo')
                .lean(),
            VehicleTag.countDocuments(queryObj),
        ]);
        items.forEach((t) => { if (t.ownerAssignedTo && t.vehicle) t.ownerAssignedTo.vehicle = t.vehicle; });

        return {
            items,
            total,
            page: parseInt(page, 10),
            pages: Math.ceil(total / limit),
        };
    } catch (error) {
        throw new Error(error.message);
    }
};

exports.getSummary = (query, user) => require('./dashboard.service').getSummary(query, user);

exports.updateStatus = async (body, user) => {
    try {
        const { shortCode, status } = body;

        const allowedStatuses = ['generated', 'assigned', 'activated', 'archived'];
        if (!allowedStatuses.includes(status)) {
            throw new Error('Invalid status');
        }

        const tag = await VehicleTag.findOneAndUpdate(
            { shortCode },
            { status },
            { new: true }
        );

        if (!tag) {
            throw new Error('Tag not found');
        }

        return {
            tagId: tag.tagId,
            shortCode: tag.shortCode,
            status: tag.status,
        };
    } catch (error) {
        throw new Error(error.message);
    }
};

// ==================== Activation ====================

const assertActivatable = (tag, user) => {
    if (tag.status === 'archived') throw new Error('Tag is archived and cannot be activated');
    if (tag.status === 'activated') throw new Error('This tag is already activated');
    // A vendor can only activate stickers that were assigned to them (staff/admin can activate any)
    if (user && user.role === 'Affiliate' && (!tag.assignedTo || String(tag.assignedTo) !== String(user._id))) {
        throw new Error('This tag is not assigned to you');
    }
};

exports.requestOtp = async (body, user) => {
    try {
        const { tagId, shortCode, phone, ip } = body;

        const tag = await VehicleTag.findOne({
            $or: [{ tagId }, { shortCode: shortCode ? String(shortCode).toLowerCase() : shortCode }],
        });

        if (!tag) {
            throw new Error('Tag not found');
        }

        assertActivatable(tag, user);
        if (user && user.role === 'Self' && !notificationService.smsEnabled()) {
            throw new Error('Self setup is not available right now. Please ask your vendor to activate this tag.');
        }

        // Without an SMS provider there is nothing to verify the phone with: the logged-in vendor/staff is the trust anchor.
        if (!notificationService.smsEnabled()) {
            return { otpRequired: false, tagId: tag.tagId, shortCode: tag.shortCode };
        }

        const otp = securityUtil.generateOtp();
        const otpHash = await securityUtil.hashOtp(otp);
        const expiresAt = new Date(Date.now() + OTP_TTL_MINUTES * 60 * 1000);

        await VehicleTagActivationToken.findOneAndUpdate(
            { tag: tag._id, phone },
            {
                otpHash,
                expiresAt,
                attempts: 0,
                context: new Map(Object.entries({ ip: ip || 'unknown' })),
            },
            { upsert: true, new: true, setDefaultsOnInsert: true }
        );

        await notificationService.sendOtp({ phone, otp });

        // The OTP is never returned to the browser: it goes to the owner's phone only.
        return {
            otpRequired: true,
            expiresAt,
            tagId: tag.tagId,
            shortCode: tag.shortCode,
        };
    } catch (error) {
        throw new Error(error.message);
    }
};

exports.confirmActivation = async (body, user) => {
    try {
        const {
            tagId,
            shortCode,
            otp,
            fullName,
            phone,
            email,
            vehicleNumber,
            vehicleType,
            city,
            preferences = {},
            ip,
            totalSaleAmount = 299,
            castAmountOfProductAndServices = 129,
        } = body;

        const session = await mongoose.startSession();

        try {
            session.startTransaction();

            const tag = await VehicleTag.findOne(
                {
                    $or: [{ tagId }, { shortCode: shortCode ? String(shortCode).toLowerCase() : shortCode }],
                },
                null,
                { session }
            );

            if (!tag) {
                throw new Error('Tag not found');
            }
            assertActivatable(tag, user);
            if (user && user.role === 'Self' && !notificationService.smsEnabled()) {
                throw new Error('Self setup is not available right now. Please ask your vendor to activate this tag.');
            }

            let token = null;
            if (notificationService.smsEnabled()) {
                token = await VehicleTagActivationToken.findOne(
                    { tag: tag._id, phone },
                    null,
                    { session }
                );

                if (!token) {
                    throw new Error('OTP expired or not requested');
                }

                if (token.attempts >= token.maxAttempts) {
                    throw new Error('Maximum verification attempts exceeded');
                }

                const isValidOtp = await securityUtil.verifyOtp(otp || '', token.otpHash);
                if (!isValidOtp) {
                    token.attempts += 1;
                    await token.save({ session });
                    throw new Error('Invalid OTP');
                }
            }

            const vehiclePayload = {
                number: vehicleNumber.trim().toUpperCase(),
                type: vehicleType || 'car',
            };

            const encryptedPhone = encryptPhone(phone);

            // One owner account per mobile number. A second QR on the same number adds a vehicle to that
            // account; it never overwrites the first one (the vehicle lives on the tag).
            const existingOwner = await VehicleTagUser.findOne({ phone }).session(session);
            const ownerFields = { encryptedPhone, isActive: true };
            if (!existingOwner) Object.assign(ownerFields, { fullName, phone, email, city, preferences: { ...preferences } });
            const vehicleTagUser = await VehicleTagUser.findOneAndUpdate(
                { phone },
                { $set: ownerFields, $addToSet: { tags: tag._id } },
                { new: true, upsert: true, setDefaultsOnInsert: true, session }
            );
            tag.vehicle = vehiclePayload;

            tag.status = 'activated';
            if (user.role === 'Affiliate' && !tag.assignedTo) tag.assignedTo = user._id; // vendor who set it up owns the sale
            tag.ownerAssignedTo = vehicleTagUser._id;
            tag.activation = {
                activatedAt: new Date(),
                activatedIp: ip || null,
                verifiedAt: new Date(),
                activatedBy: user._id,
            };

            await tag.save({ session });
            if (token) await VehicleTagActivationToken.deleteOne({ _id: token._id }, { session });

            await session.commitTransaction();

            // create a sale for the affiliate user in background not wait for the response
            //  using the vehicletagSale.service.js file
            let salesPersonId = '';
            if (user.role === 'Affiliate') {
                /// if affiliate hai then we hi sale kiya hoga 
                salesPersonId = user._id;
            } else if (require('../../config/permissions').STAFF_ROLES.includes(user.role)) {
                if (tag?.assignedTo) {
                    ///// agar admin hai then wo assign use ka sale activate 
                    // kr rha hoga means assign hi sale kiya hoga
                    salesPersonId = tag?.assignedTo || null;
                } else {
                    console.log('No affiliate assigned to this tag');
                    salesPersonId = user._id;
                }

            }

            if (user.role === 'Self') {
                // Customer set the tag up on the scan page: the sale (if any) belongs to the partner the sticker was given to.
                salesPersonId = tag.assignedTo || '';
                if (!salesPersonId) {
                    return { tagId: tag.tagId, shortCode: tag.shortCode, shortUrl: tag.shortUrl, assignedTo: { fullName: vehicleTagUser.fullName, phone: vehicleTagUser.phone, vehicle: tag.vehicle }, sale: '' };
                }
            }

            ////get commission percentage from user model
            const commissionDoc = await UserModel.findById({_id: salesPersonId}).select('commissionPercentage');
            if (!commissionDoc) {
                throw new Error('Commission percentage not found');
            }
            const commissionPercentage = Number(commissionDoc.commissionPercentage) || 0;

            const commisionAmountOfSalesPerson = (totalSaleAmount * commissionPercentage) / 100;
            const commisionAmountOfOwner = (totalSaleAmount - castAmountOfProductAndServices) - commisionAmountOfSalesPerson;

            const saleBody = {
                tag: tag._id,
                SalesPerson: salesPersonId,  //this is imp 
                owner: vehicleTagUser._id,
                saleDate: new Date(),
                saleType: 'not-confirmed',
                totalSaleAmount: totalSaleAmount || 0,
                commisionAmountOfSalesPerson: commisionAmountOfSalesPerson || 0,
                commisionAmountOfOwner: commisionAmountOfOwner || 0,
                castAmountOfProductAndServices: castAmountOfProductAndServices || 0,
                paymentStatus: 'pending',
                varificationStatus: 'pending',
                message: [
                    {   
                        message:   `Tag activated successfully By 
                        ${user.fullName}(${user.phone} & ${user._id})
                        and owner is ${vehicleTagUser.fullName}(${vehicleTagUser.phone}
                          & ${vehicleTagUser.email}) and tag is ${tag.tagId}(${tag.shortCode}) and 
                        short code is ${tag.shortCode}`,
                    },
                ],
                paymentImageOrScreenShot: null,
                createdBy: user._id || salesPersonId,
                updatedBy: user._id || salesPersonId,
                createdAt: new Date(),
                updatedAt: new Date(),
            };
            const sale = await SaleCreateForAffiliate(saleBody, user.role === 'Self' ? { _id: salesPersonId, role: 'Affiliate', fullName: 'Customer self-setup' } : user).catch((error) => {
                console.error('Error creating sale for affiliate user:', error);
            });

            return {
                tagId: tag.tagId,
                shortCode: tag.shortCode,
                shortUrl: tag.shortUrl,
                assignedTo: {
                    fullName: vehicleTagUser.fullName,
                    phone: vehicleTagUser.phone,
                    vehicle: tag.vehicle,
                },
                sale: sale?._id || '',
            };
        } catch (error) {
            await session.abortTransaction();
            throw error;
        } finally {
            session.endSession();
        }
    } catch (error) {
        throw new Error(error.message);
    }
};

// ==================== Messages ====================

exports.submitMessage = async (body, user) => {
    try {
        const { shortCode, message, ip, userAgent, meta } = body;

        const tag = await VehicleTag.findOne({ shortCode }).populate('ownerAssignedTo');

        if (!tag) {
            throw new Error('Tag not found');
        }
        if (tag.paused) {
            throw new Error('This tag is temporarily unavailable');
        }

        if (tag.status !== 'activated') {
            throw new Error('Tag is not active yet');
        }

        const senderIpHash = securityUtil.hashIp(ip || 'unknown');

        const sanitizeMeta = (meta = {}) =>
            Object.fromEntries(
                Object.entries(meta).filter(([, value]) => value !== undefined && value !== null && value !== '')
            );

        const metaPayload = sanitizeMeta(meta);

        const entry = await VehicleTagMessage.create({
            tag: tag._id,
            channel: 'message',
            message,
            senderIpHash,
            userAgent: userAgent || 'unknown',
            meta: metaPayload,
        });

        tag.activation = {
            ...(tag.activation || {}),
            lastMessageAt: new Date(),
        };
        await tag.save();

        // Notify owner (SMS when configured; never blocks the visitor)
        notificationService.notifyOwner({ tag, owner: tag.ownerAssignedTo, kind: 'message', meta: metaPayload });

        return entry;
    } catch (error) {
        throw new Error(error.message);
    }
};

exports.requestCallBack = async (body, user) => {
    try {
        const { shortCode, ip, userAgent, meta } = body;

        const tag = await VehicleTag.findOne({ shortCode }).populate('ownerAssignedTo');

        if (!tag) {
            throw new Error('Tag not found');
        }
        if (tag.paused) {
            throw new Error('This tag is temporarily unavailable');
        }

        if (tag.status !== 'activated') {
            throw new Error('Tag is not active yet');
        }

        const senderIpHash = securityUtil.hashIp(ip || 'unknown');

        const sanitizeMeta = (meta = {}) =>
            Object.fromEntries(
                Object.entries(meta).filter(([, value]) => value !== undefined && value !== null && value !== '')
            );

        const metaPayload = sanitizeMeta(meta);

        const entry = await VehicleTagMessage.create({
            tag: tag._id,
            channel: 'call-request',
            senderIpHash,
            userAgent: userAgent || 'unknown',
            meta: metaPayload,
        });

        // Notify owner (SMS when configured; never blocks the visitor)
        notificationService.notifyOwner({ tag, owner: tag.ownerAssignedTo, kind: 'call-request', meta: metaPayload });

        return entry;
    } catch (error) {
        throw new Error(error.message);
    }
};

// ==================== Virtual Calls ====================

exports.getVirtualNumber = async (body, user) => {
    try {
        const virtualNumber = config.notification.twilio.phoneNumber;
        if (!virtualNumber) {
            throw new Error('Twilio phone number is not configured');
        }

        const formatPhoneNumber = (phone) => {
            if (!phone) return null;
            const cleaned = phone.replace(/\D/g, '');
            if (cleaned.startsWith('0')) {
                return `+91${cleaned.substring(1)}`;
            }
            if (!cleaned.startsWith('+')) {
                return `+91${cleaned}`;
            }
            return `+${cleaned}`;
        };

        return {
            virtualNumber: formatPhoneNumber(virtualNumber),
        };
    } catch (error) {
        throw new Error(error.message);
    }
};

exports.initiateCall = async (body, user) => {
    try {
        const { shortCode, visitorPhone, metadata = {} } = body;

        const tag = await VehicleTag.findOne({ shortCode }).populate('ownerAssignedTo');

        if (!tag) {
            throw new Error('Tag not found');
        }
        if (tag.paused) {
            throw new Error('This tag is temporarily unavailable');
        }

        if (tag.status !== 'activated') {
            throw new Error('Tag is not active yet');
        }

        const owner = tag.ownerAssignedTo;
        if (!owner || !owner.phone) {
            throw new Error('Tag owner phone number not found');
        }

        const { accountSid, authToken, phoneNumber } = config.notification.twilio;
        if (!accountSid || !authToken || !phoneNumber) {
            throw new Error('Twilio is not configured');
        }

        let twilioClient;
        try {
            const Twilio = require('twilio');
            twilioClient = new Twilio(accountSid, authToken);
        } catch (error) {
            throw new Error('Twilio SDK not available');
        }

        const formatPhoneNumber = (phone) => {
            if (!phone) return null;
            const cleaned = phone.replace(/\D/g, '');
            if (cleaned.startsWith('0')) {
                return `+91${cleaned.substring(1)}`;
            }
            if (!cleaned.startsWith('+')) {
                return `+91${cleaned}`;
            }
            return `+${cleaned}`;
        };

        const virtualNumber = formatPhoneNumber(phoneNumber);
        const formattedVisitorPhone = formatPhoneNumber(visitorPhone);
        const formattedOwnerPhone = formatPhoneNumber(owner.phone);

        if (!formattedVisitorPhone || !formattedOwnerPhone) {
            throw new Error('Invalid phone number format');
        }

        const baseUrl = config.publicBaseUrl.replace(/\/$/, '');
        const callStatusCallback = `${baseUrl}/api/v1/call/status`;
        const callConnectUrl = `${baseUrl}/api/v1/call/connect?shortCode=${shortCode}&visitorPhone=${encodeURIComponent(formattedVisitorPhone)}&ownerPhone=${encodeURIComponent(formattedOwnerPhone)}`;

        const call = await twilioClient.calls.create({
            to: virtualNumber,
            from: formattedVisitorPhone,
            url: callConnectUrl,
            statusCallback: callStatusCallback,
            statusCallbackEvent: ['initiated', 'ringing', 'answered', 'completed'],
            statusCallbackMethod: 'POST',
            record: false,
        });

        const virtualCall = await VirtualCall.create({
            tag: tag._id,
            ownerPhone: formattedOwnerPhone,
            visitorPhone: formattedVisitorPhone,
            virtualNumber,
            twilioCallSid: call.sid,
            status: 'initiated',
            direction: 'inbound',
            metadata,
        });

        return {
            callSid: call.sid,
            virtualNumber,
            status: 'initiated',
            virtualCallId: virtualCall._id,
        };
    } catch (error) {
        throw new Error(error.message);
    }
};

exports.getCallHistory = async (query, user) => {
    try {
        const { shortCode, limit = 10, page = 1 } = query;

        const tag = await VehicleTag.findOne({ shortCode });
        if (!tag) {
            throw new Error('Tag not found');
        }

        const skip = (page - 1) * limit;
        const [calls, total] = await Promise.all([
            VirtualCall.find({ tag: tag._id })
                .sort({ createdAt: -1 })
                .skip(skip)
                .limit(parseInt(limit, 10))
                .lean(),
            VirtualCall.countDocuments({ tag: tag._id }),
        ]);

        return {
            calls,
            total,
            page: parseInt(page, 10),
            pages: Math.ceil(total / limit),
        };
    } catch (error) {
        throw new Error(error.message);
    }
};

// ==================== Affiliate Assignment ====================

exports.assignToAffiliate = async (body, user) => {
    try {
        const { tagIds, shortCodes, affiliateId } = body;

        if (!affiliateId) {
            throw new Error('Affiliate ID is required');
        }

        if ((!tagIds || tagIds.length === 0) && (!shortCodes || shortCodes.length === 0)) {
            throw new Error('Either tagIds or shortCodes is required');
        }

        const query = {};
        if (tagIds && tagIds.length > 0) {
            query.tagId = { $in: tagIds };
        }
        if (shortCodes && shortCodes.length > 0) {
            if (query.tagId) {
                query.$or = [
                    { tagId: { $in: tagIds } },
                    { shortCode: { $in: shortCodes } },
                ];
                delete query.tagId;
            } else {
                query.shortCode = { $in: shortCodes };
            }
        }

        const target = await UserModel.findOne({ _id: affiliateId, role: 'Affiliate' }).select('_id').lean();
        if (!target) throw new Error('Partner not found');
        // never touch stickers that are already activated / archived
        query.status = { $in: ['generated', 'assigned'] };

        const result = await VehicleTag.updateMany(
            query,
            {
                $set: {
                    assignedTo: affiliateId,
                    status: 'assigned',
                },
            }
        );

        return {
            matched: result.matchedCount,
            modified: result.modifiedCount,
        };
    } catch (error) {
        throw new Error(error.message);
    }
};

exports.getAffiliateTags = async (query, user) => {
    try {
        const { page = 1, limit = 25, status } = query;
        const affiliateId = user._id;

        const queryObj = {
            assignedTo: affiliateId,
        };

        if (status) {
            queryObj.status = status;
        }

        const skip = (page - 1) * limit;
        const [items, total] = await Promise.all([
            VehicleTag.find(queryObj)
                .sort({ createdAt: -1 })
                .skip(skip)
                .limit(parseInt(limit, 10))
                .populate('ownerAssignedTo')
                .lean(),
            VehicleTag.countDocuments(queryObj),
        ]);
        items.forEach((t) => { if (t.ownerAssignedTo && t.vehicle) t.ownerAssignedTo.vehicle = t.vehicle; });

        return {
            items,
            total,
            page: parseInt(page, 10),
            pages: Math.ceil(total / limit),
        };
    } catch (error) {
        throw new Error(error.message);
    }
};

// ==================== Webhooks ====================

exports.updateCallStatus = async (body, user) => {
    try {
        const { callSid, status, duration, metadata = {} } = body;

        const virtualCall = await VirtualCall.findOne({ twilioCallSid: callSid });
        if (!virtualCall) {
            return null;
        }

        const statusMap = {
            queued: 'initiated',
            ringing: 'ringing',
            'in-progress': 'in-progress',
            completed: 'completed',
            busy: 'busy',
            'no-answer': 'no-answer',
            canceled: 'canceled',
            failed: 'failed',
        };

        const mappedStatus = statusMap[status] || status;

        const updateData = {
            status: mappedStatus,
            ...metadata,
        };

        if (duration) {
            updateData.duration = duration;
        }

        if (mappedStatus === 'in-progress' && !virtualCall.startedAt) {
            updateData.startedAt = new Date();
        }

        if (['completed', 'failed', 'busy', 'no-answer', 'canceled'].includes(mappedStatus)) {
            updateData.endedAt = new Date();
            if (!updateData.startedAt && virtualCall.startedAt) {
                updateData.startedAt = virtualCall.startedAt;
            }
        }

        await VirtualCall.updateOne({ _id: virtualCall._id }, { $set: updateData });

        return virtualCall;
    } catch (error) {
        throw new Error(error.message);
    }
};
