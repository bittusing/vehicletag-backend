/**
 * One-time (idempotent) migration: the vehicle moves from the owner record to each tag, and owners become
 * unique per mobile number.   node scripts/migrate-owner-vehicles.js        (DRY_RUN=1 to only report)
 */
require('dotenv').config({ path: require('path').join(__dirname, '../server/config/.env') });
const mongoose = require('mongoose');

(async () => {
  const dry = !!process.env.DRY_RUN;
  await mongoose.connect(process.env.MONGO_URI);
  const Tag = require('../server/api/vehicletag/models/vehicleTag.model');
  const Owner = require('../server/api/vehicletag/models/vehicleTagUser.model');
  let Sale = null;
  try { Sale = require('../server/api/vehicletagSale/vehicletagSale.model'); } catch (e) { /* optional */ }

  // 1. copy vehicle onto tags
  let copied = 0;
  for (const t of await Tag.find({ ownerAssignedTo: { $ne: null }, vehicle: { $exists: false } }).lean()) {
    const o = await Owner.findById(t.ownerAssignedTo).lean();
    if (o && o.vehicle && o.vehicle.number) {
      copied++;
      if (!dry) await Tag.updateOne({ _id: t._id }, { $set: { vehicle: o.vehicle } });
    }
  }
  console.log('tags getting a vehicle:', copied);

  // 2. merge owners that share a phone
  const dups = await Owner.aggregate([{ $group: { _id: '$phone', ids: { $push: '$_id' }, n: { $sum: 1 } } }, { $match: { n: { $gt: 1 } } }]);
  for (const d of dups) {
    const docs = await Owner.find({ _id: { $in: d.ids } }).sort({ createdAt: 1 });
    const keep = docs[0];
    for (const other of docs.slice(1)) {
      console.log('merge owner', String(other._id), '->', String(keep._id), 'phone', d._id);
      if (dry) continue;
      await Tag.updateMany({ ownerAssignedTo: other._id }, { $set: { ownerAssignedTo: keep._id } });
      if (Sale) await Sale.updateMany({ owner: other._id }, { $set: { owner: keep._id } });
      await Owner.deleteOne({ _id: other._id });
    }
    if (!dry) {
      const all = await Tag.find({ ownerAssignedTo: keep._id }).select('_id').lean();
      await Owner.updateOne({ _id: keep._id }, { $set: { tags: all.map((x) => x._id) } });
    }
  }

  // 3. indexes: drop the old unique vehicle.number, build unique phone
  if (!dry) {
    try { await Owner.collection.dropIndex('vehicle.number_1'); console.log('dropped vehicle.number_1'); } catch (e) { /* not present */ }
    await Owner.syncIndexes();
    console.log('indexes synced');
  }
})().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
