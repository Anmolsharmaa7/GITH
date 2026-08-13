import { Router } from 'express';
import {
  createRazorpayPaymentOrder,
  createStripeSession,
  getPaymentStatus,
  verifyRazorpayPayment
} from '../controllers/paymentController.js';
import { authenticate } from '../middleware/auth.js';

const router = Router();

router.use(authenticate);
router.post('/stripe/session', createStripeSession);
router.post('/razorpay/order', createRazorpayPaymentOrder);
router.post('/razorpay/verify', verifyRazorpayPayment);
router.get('/status/:bookingId', getPaymentStatus);

export default router;
