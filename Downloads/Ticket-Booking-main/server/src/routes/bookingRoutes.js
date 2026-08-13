import { Router } from 'express';
import {
  cancelBooking,
  createBooking,
  getBookingById,
  getMyBookings,
  scanTicket
} from '../controllers/bookingController.js';
import { authenticate, requireOrganizerOrAdmin } from '../middleware/auth.js';

const router = Router();

router.use(authenticate);
router.post('/', createBooking);
router.get('/', getMyBookings);
router.post('/scan', requireOrganizerOrAdmin, scanTicket);
router.get('/:id', getBookingById);
router.patch('/:id/cancel', cancelBooking);

export default router;
