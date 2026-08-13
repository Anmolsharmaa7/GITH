import crypto from 'crypto';
import QRCode from 'qrcode';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';

const sign = (payload) =>
  crypto
    .createHmac('sha256', env.QR_SECRET)
    .update(JSON.stringify(payload))
    .digest('hex');

export const generateTicketQr = async (booking) => {
  const payload = {
    bookingId: String(booking._id),
    bookingCode: booking.bookingCode,
    eventId: String(booking.event),
    userId: String(booking.user),
    issuedAt: new Date().toISOString()
  };

  const ticket = {
    payload,
    signature: sign(payload)
  };

  const data = Buffer.from(JSON.stringify(ticket)).toString('base64url');
  const imageDataUrl = await QRCode.toDataURL(data, {
    errorCorrectionLevel: 'M',
    margin: 2,
    width: 420
  });

  return {
    data,
    dataHash: crypto.createHash('sha256').update(data).digest('hex'),
    imageDataUrl,
    issuedAt: new Date()
  };
};

export const verifyTicketQr = (qrData) => {
  try {
    const decoded = JSON.parse(Buffer.from(qrData, 'base64url').toString('utf8'));
    const expected = sign(decoded.payload);
    const expectedBuffer = Buffer.from(expected);
    const signatureBuffer = Buffer.from(decoded.signature || '');

    if (
      !decoded.payload?.bookingId ||
      !decoded.payload?.eventId ||
      expectedBuffer.length !== signatureBuffer.length ||
      !crypto.timingSafeEqual(expectedBuffer, signatureBuffer)
    ) {
      throw new Error('Invalid ticket signature');
    }

    return decoded.payload;
  } catch (_error) {
    throw new ApiError(400, 'Invalid QR ticket');
  }
};
