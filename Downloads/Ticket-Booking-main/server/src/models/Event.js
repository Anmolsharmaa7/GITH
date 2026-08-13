import mongoose from 'mongoose';

export const ticketTierSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true
    },
    price: {
      type: Number,
      required: true,
      min: 0
    },
    currency: {
      type: String,
      required: true,
      default: 'INR',
      uppercase: true,
      trim: true
    },
    quantity: {
      type: Number,
      required: true,
      min: 1
    },
    sold: {
      type: Number,
      default: 0,
      min: 0
    },
    maxPerBooking: {
      type: Number,
      default: 10,
      min: 1,
      max: 20
    }
  },
  { timestamps: true }
);

ticketTierSchema.pre('validate', function validateSoldCount(next) {
  if (this.sold > this.quantity) {
    return next(new Error('Sold ticket count cannot exceed quantity'));
  }
  return next();
});

const eventSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
      index: 'text'
    },
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true
    },
    description: {
      type: String,
      required: true,
      trim: true,
      index: 'text'
    },
    category: {
      type: String,
      required: true,
      trim: true,
      index: true
    },
    organizer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true
    },
    bannerUrl: {
      type: String,
      default: ''
    },
    location: {
      venue: { type: String, required: true, trim: true, index: 'text' },
      address: { type: String, required: true, trim: true },
      city: { type: String, required: true, trim: true, index: true },
      state: { type: String, default: '', trim: true },
      country: { type: String, required: true, trim: true, index: true }
    },
    dateTime: {
      start: { type: Date, required: true, index: true },
      end: { type: Date, required: true }
    },
    ticketTiers: {
      type: [ticketTierSchema],
      validate: [(value) => value.length > 0, 'At least one ticket tier is required']
    },
    status: {
      type: String,
      enum: ['draft', 'pending', 'published', 'rejected', 'cancelled'],
      default: 'pending',
      index: true
    },
    moderationNote: {
      type: String,
      default: ''
    },
    deletedAt: Date
  },
  { timestamps: true }
);

eventSchema.index({
  title: 'text',
  description: 'text',
  category: 'text',
  'location.city': 'text',
  'location.venue': 'text'
});
eventSchema.index({ status: 1, category: 1, 'dateTime.start': 1 });
eventSchema.index({ organizer: 1, status: 1, createdAt: -1 });
eventSchema.index({ 'location.city': 1, 'dateTime.start': 1 });

eventSchema.virtual('totalCapacity').get(function getTotalCapacity() {
  return this.ticketTiers.reduce((sum, tier) => sum + tier.quantity, 0);
});

eventSchema.virtual('ticketsSold').get(function getTicketsSold() {
  return this.ticketTiers.reduce((sum, tier) => sum + tier.sold, 0);
});

eventSchema.set('toJSON', { virtuals: true });
eventSchema.set('toObject', { virtuals: true });

export const Event = mongoose.model('Event', eventSchema);
