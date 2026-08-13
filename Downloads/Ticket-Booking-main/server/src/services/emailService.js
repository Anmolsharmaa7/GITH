import nodemailer from 'nodemailer';
import { env } from '../config/env.js';

let cachedTransporter;

const getTransporter = () => {
  if (cachedTransporter) return cachedTransporter;

  if (
    env.MAIL_DISABLED ||
    !env.SMTP_HOST ||
    !env.SMTP_USER ||
    !env.SMTP_PASS
  ) {
    cachedTransporter = nodemailer.createTransport({ jsonTransport: true });
    return cachedTransporter;
  }

  cachedTransporter = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE,
    auth: {
      user: env.SMTP_USER,
      pass: env.SMTP_PASS
    }
  });

  return cachedTransporter;
};

export const sendBookingConfirmationEmail = async (booking) => {
  const populated = await booking.populate([
    { path: 'event', select: 'title dateTime location bannerUrl' },
    { path: 'user', select: 'name email' }
  ]);

  if (!populated.user?.email || !populated.qrCode?.imageDataUrl) {
    return;
  }

  const qrBase64 = populated.qrCode.imageDataUrl.split(',')[1];
  const eventDate = new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'full',
    timeStyle: 'short'
  }).format(populated.event.dateTime.start);

  await getTransporter().sendMail({
    from: env.MAIL_FROM,
    to: populated.user.email,
    subject: `Your ticket for ${populated.event.title}`,
    html: `
      <div style="font-family:Arial,sans-serif;line-height:1.5;color:#111827">
        <h1 style="font-size:22px">Booking confirmed</h1>
        <p>Hi ${populated.user.name}, your ticket is confirmed.</p>
        <p><strong>Event:</strong> ${populated.event.title}</p>
        <p><strong>Date:</strong> ${eventDate}</p>
        <p><strong>Venue:</strong> ${populated.event.location.venue}, ${populated.event.location.city}</p>
        <p><strong>Booking code:</strong> ${populated.bookingCode}</p>
        <p>Show the attached QR code at the venue entrance.</p>
      </div>
    `,
    attachments: [
      {
        filename: `${populated.bookingCode}-qr-ticket.png`,
        content: Buffer.from(qrBase64, 'base64'),
        contentType: 'image/png'
      }
    ]
  });
};
