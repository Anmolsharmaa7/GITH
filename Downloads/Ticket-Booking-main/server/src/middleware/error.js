import multer from 'multer';
import mongoose from 'mongoose';
import { ZodError } from 'zod';

export const notFound = (req, _res, next) => {
  const error = new Error(`Route not found: ${req.originalUrl}`);
  error.statusCode = 404;
  next(error);
};

export const errorHandler = (error, _req, res, _next) => {
  let statusCode = error.statusCode || 500;
  let message = error.message || 'Internal server error';
  let details = error.details || null;

  if (error instanceof ZodError) {
    statusCode = 422;
    message = 'Validation failed';
    details = error.flatten();
  }

  if (error instanceof mongoose.Error.CastError) {
    statusCode = 400;
    message = 'Invalid resource id';
  }

  if (error instanceof mongoose.Error.ValidationError) {
    statusCode = 422;
    message = 'Validation failed';
    details = Object.values(error.errors).map((item) => item.message);
  }

  if (error instanceof multer.MulterError) {
    statusCode = 422;
    message = error.message;
  }

  if (error.code === 11000) {
    statusCode = 409;
    const fields = Object.keys(error.keyValue || {});
    message = fields.length ? `Duplicate value for ${fields.join(', ')}` : 'Duplicate record';
  }

  if (process.env.NODE_ENV !== 'production') {
    console.error(error);
  }

  res.status(statusCode).json({
    success: false,
    message,
    details
  });
};
