const mongoose = require('mongoose');
const timestamps = require('mongoose-timestamp');
const mongooseDelete = require('mongoose-delete');

const { Schema } = mongoose;


const UserSchema = new Schema({
  name: {
    type: String,
    required: false,
    trim: true
  },
  email: {
    type: String,
    required: false,
    trim: true,
  },
  phone: {
    type: String,
    required: false,
    trim: true,
  },
  hashedPassword: {
    type: String
  },
  role: {
    type: String,
    required: true,
    enum: ['Super Admin', 'Admin', 'Operations Manager', 'Sales Manager', 'Accountant', 'Support Admin', 'Affiliate', 'User'],
    default: 'User'
  },
  profilePic: {
    type: String
  },
  department: { type: mongoose.Schema.Types.ObjectId, ref: 'Department' },
  designation: { type: String, trim: true },
  deviceInfo: {
     type: Object,
     required: false
  },
  googleToken: {
    type: String,
    required: false
  },
  deviceToken: {
    type: String,
    required: false
  },
  resetPasswordToken: {
    type: String
  },
  otp: {
    type: String
  },
  otpExpiry: {
    type: Date
  },
  otpAttempts: {
    type: Number,
    default: 0
  },
  otpVerified: {
    type: Boolean,
    default: false
  },
  hashSalt: {
    type: String
  },
  isEmailVerified: {
    type: Boolean,
    default: false
  },
  isMobileVerified: {
    type: Boolean,
    default: false
  },
  isActive: {
    type: Boolean,
    default: true
  },

  lastLogin: {
    type: Date,
    default: null
  },
  loginAttempts: {
    type: Number,
    default: 0
  },
  lastLogout: {
    type: Date,
    default: null
  },
  androidVersion: {
    type: String,
    default: null   
  },
  iosVersion: {
    type: String,
    default: null
  },
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User"
  },
  ipaddress: {
    type: String
  },
  fcmMobileToken: {
    type: String
  },
  
  bio: {
    type: String
  },
 
  isPrime: {
    type: Boolean,
    default: false
  },

  //////// affiliate user specific fields
  address: {
    type: String
  },
  city: {
    type: String
  },
  state: {
    type: String
  },
  pincode: {
    type: String
  },
  companyName: {
    type: String
  },
  referralCode: {
    type: String,
    index: true,
    unique: true,
    sparse: true,
    uppercase: true,
    trim: true
  },
  commissionPercentage: {
    type: Number,
    default: 0
  },

  //////// affiliate user specific fields
});

// Add plugins
UserSchema.plugin(timestamps);
UserSchema.plugin(mongooseDelete, {
  deletedBy: true,
  deletedAt: true
});

// Require at least one of email or phone
UserSchema.pre('validate', function (next) {
  if (!this.email && !this.phone) {
    return next(new Error('Either email or phone is required.'));
  }
  next();
});

// Never leak credentials / secrets in API responses
UserSchema.set('toJSON', {
  transform: (_doc, ret) => {
    delete ret.hashedPassword; delete ret.hashSalt; delete ret.otp; delete ret.otpExpiry; delete ret.otpAttempts; delete ret.otpVerified;
    delete ret.resetPasswordToken; delete ret.googleToken;
    return ret;
  },
});

// Enforce uniqueness only when the field is present and not empty
UserSchema.index(
  { email: 1 },
  { unique: true, sparse: true, partialFilterExpression: { email: { $exists: true, $ne: '' } } }
);
UserSchema.index(
  { phone: 1 },
  { unique: true, sparse: true, partialFilterExpression: { phone: { $exists: true, $ne: '' } } }
);

// Export the model
module.exports = mongoose.models.User || mongoose.model('User', UserSchema);
