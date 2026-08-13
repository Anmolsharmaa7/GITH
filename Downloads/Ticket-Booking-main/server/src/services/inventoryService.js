import { Booking } from '../models/Booking.js';
import { Event } from '../models/Event.js';

export const releaseBookingInventory = async (booking, session = null, nextStatus = 'cancelled') => {
  if (!booking || booking.status !== 'pending') return booking;

  const event = await Event.findById(booking.event).session(session);
  if (event) {
    const tier = event.ticketTiers.id(booking.ticketTierId);
    if (tier) {
      tier.sold = Math.max(0, tier.sold - booking.quantity);
      await event.save({ session });
    }
  }

  booking.status = nextStatus;
  booking.cancelledAt = nextStatus === 'cancelled' ? new Date() : booking.cancelledAt;
  await booking.save({ session });
  return booking;
};

export const expireOldPendingBookings = async (eventId = null) => {
  const filter = {
    status: 'pending',
    expiresAt: { $lte: new Date() }
  };

  if (eventId) filter.event = eventId;

  const expiredBookings = await Booking.find(filter).limit(100);

  for (const booking of expiredBookings) {
    await releaseBookingInventory(booking, null, 'expired');
  }

  return expiredBookings.length;
};
