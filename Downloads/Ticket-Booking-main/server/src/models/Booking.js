import crypto from 'crypto';
import mongoose from 'mongoose';

const activeBookingStatuses = ['pending', 'confirmed', 'checked_in'];

const bookingSchema = new mongoose.Schema(
  {
    bookingCode: {
      type: String,
      required: true,
      unique: true,
      index: true,
      default: () => `TB-${crypto.randomBytes(5).toString('hex').toUpperCase()}`
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true
    },
    event: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Event',
      required: true,
      index: true
    },
    ticketTierId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true
    },
    ticketTierSnapshot: {
      name: { type: String, required: true },
      price: { type: Number, required: true },
      currency: { type: String, required: true }
    },
    quantity: {
      type: Number,
      required: true,
      min: 1
    },
    totalAmount: {
      type: Number,
      required: true,
      min: 0
    },
    currency: {
      type: String,
      required: true,
      uppercase: true
    },
    status: {
      type: String,
      enum: ['pending', 'confirmed', 'cancelled', 'expired', 'checked_in'],
      default: 'pending',
      index: true
    },
    paymentProvider: {
      type: String,
      enum: ['stripe', 'razorpay'],
      required: true
    },
    payment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Payment'
    },
    qrCode: {
      data: String,
      dataHash: String,
      imageDataUrl: String,
      issuedAt: Date
    },
    checkedInAt: Date,
    cancelledAt: Date,
    expiresAt: {
      type: Date,
      index: true
    }
  },
  { timestamps: true }
);

bookingSchema.index(
  { user: 1, event: 1 },
  {
    unique: true,
    partialFilterExpression: { status: { $in: activeBookingStatuses } }
  }
);
bookingSchema.index({ event: 1, status: 1, createdAt: -1 });
bookingSchema.index({ user: 1, status: 1, createdAt: -1 });
bookingSchema.index({ 'qrCode.dataHash': 1 }, { sparse: true });

export const Booking = mongoose.model('Booking', bookingSchema);
export { activeBookingStatuses };
