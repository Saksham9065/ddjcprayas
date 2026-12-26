import "server-only";

import { Schema, model, models, type Document } from "mongoose";

export interface IPublicSubmissionAttempt extends Document {
  key: string;
  createdAt: Date;
}

const publicSubmissionAttemptSchema =
  new Schema<IPublicSubmissionAttempt>(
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

publicSubmissionAttemptSchema.index({ key: 1, createdAt: -1 });

publicSubmissionAttemptSchema.index(
  { createdAt: 1 },
  { expireAfterSeconds: 86400 }
);

export const PublicSubmissionAttempt =
  models.PublicSubmissionAttempt ||
  model<IPublicSubmissionAttempt>(
    "PublicSubmissionAttempt",
    publicSubmissionAttemptSchema
  );