import "server-only";


import { Schema, model, models, type Document } from "mongoose";

export interface IAdminLoginAttempt extends Document {
  key: string;
  createdAt: Date;
}

const adminLoginAttemptSchema = new Schema<IAdminLoginAttempt>(
  {
    key: {
      type: String,
      required: true,
      index: true,
    },
    createdAt: {
      type: Date,
      default: Date.now,
      immutable: true,
    },
  },
  {
    versionKey: false,
  }
);

// Fast lookup of failed attempts in a time window.
adminLoginAttemptSchema.index({ key: 1, createdAt: -1 });

// Automatically delete old records after 24 hours.
adminLoginAttemptSchema.index(
  { createdAt: 1 },
  { expireAfterSeconds: 86400 }
);

export const AdminLoginAttempt =
  models.AdminLoginAttempt ||
  model<IAdminLoginAttempt>("AdminLoginAttempt", adminLoginAttemptSchema);
