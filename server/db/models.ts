import mongoose, { Schema, type Document, type Model, type Types } from 'mongoose';

export const ALLOWED_EXPENSE_CATEGORIES = [
  'Food & Delivery',
  'Chai & Coffee',
  'Auto & Metro',
  'Shopping & Skincare',
  'Hangouts',
  'Subscriptions',
  'Essentials',
] as const;

export type ExpenseCategoryEnum = (typeof ALLOWED_EXPENSE_CATEGORIES)[number];

export const ALLOWED_CARD_ICONS = [
  'groceries',
  'food',
  'travel',
  'shopping',
  'hangouts',
  'bills',
  'wallet',
] as const;

export const ALLOWED_TX_SOURCES = [
  'manual',
  'ai-text',
  'ai-receipt',
  'upi-scan-pay',
  'order-paste',
  'bank-statement',
] as const;

export interface IUser extends Document {
  _id: Types.ObjectId;
  name: string;
  email: string;
  passwordHash: string;
  monthlyAllowance: number;
  savingsGoal: number;
  savingsVault: number;
  xp: number;
  level: number;
  streakDays: number;
  paydayDay: number;
  rolledOverByMonth: Record<string, Record<string, number>>;
  createdAt: Date;
  updatedAt: Date;
}

const UserSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true, maxlength: 48 },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    passwordHash: { type: String, required: true, select: false },
    monthlyAllowance: { type: Number, required: true, default: 50000, min: 0 },
    savingsGoal: { type: Number, required: true, default: 10000, min: 0 },
    savingsVault: { type: Number, required: true, default: 0, min: 0 },
    xp: { type: Number, required: true, default: 0, min: 0 },
    level: { type: Number, required: true, default: 1, min: 1 },
    streakDays: { type: Number, required: true, default: 0, min: 0 },
    paydayDay: { type: Number, required: true, default: 1, min: 1, max: 31 },
    rolledOverByMonth: { type: Schema.Types.Mixed, default: () => ({}) },
  },
  { timestamps: true }
);

export interface IEnvelope extends Document {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  clientId?: string;
  name: string;
  icon: (typeof ALLOWED_CARD_ICONS)[number];
  allocatedAmount: number;
  categories: ExpenseCategoryEnum[];
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const EnvelopeSchema = new Schema<IEnvelope>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    clientId: { type: String, trim: true, maxlength: 64 },
    name: { type: String, required: true, trim: true, maxlength: 48 },
    icon: { type: String, enum: ALLOWED_CARD_ICONS, default: 'wallet' },
    allocatedAmount: { type: Number, required: true, min: 0 },
    categories: {
      type: [String],
      enum: ALLOWED_EXPENSE_CATEGORIES,
      default: ['Essentials'],
    },
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true }
);

EnvelopeSchema.index({ userId: 1, isActive: 1 });
EnvelopeSchema.index({ userId: 1, clientId: 1 }, { sparse: true });

export interface ITransaction extends Document {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  clientId?: string;
  envelopeId?: Types.ObjectId;
  cardId?: string;
  title: string;
  normalizedMerchant: string;
  amount: number;
  category: ExpenseCategoryEnum;
  isImpulse: boolean;
  source: (typeof ALLOWED_TX_SOURCES)[number];
  vpa?: string;
  splitOwed: number;
  splitSettled: boolean;
  occurredAt: Date;
  dedupeHash?: string;
  createdAt: Date;
  updatedAt: Date;
}

const TransactionSchema = new Schema<ITransaction>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    clientId: { type: String, trim: true, maxlength: 64 },
    envelopeId: { type: Schema.Types.ObjectId, ref: 'Envelope' },
    cardId: { type: String, trim: true, maxlength: 64 },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    normalizedMerchant: { type: String, required: true, lowercase: true, trim: true, maxlength: 120 },
    amount: { type: Number, required: true, min: 0.01 },
    category: {
      type: String,
      enum: ALLOWED_EXPENSE_CATEGORIES,
      required: true,
      default: 'Essentials',
    },
    isImpulse: { type: Boolean, default: false },
    source: { type: String, enum: ALLOWED_TX_SOURCES, default: 'manual' },
    vpa: { type: String, lowercase: true, trim: true, maxlength: 120 },
    splitOwed: { type: Number, default: 0, min: 0 },
    splitSettled: { type: Boolean, default: false },
    occurredAt: { type: Date, required: true, default: () => new Date(), index: true },
    dedupeHash: { type: String, trim: true, maxlength: 80 },
  },
  { timestamps: true }
);

TransactionSchema.index({ userId: 1, occurredAt: -1 });
TransactionSchema.index({ userId: 1, category: 1, occurredAt: -1 });
TransactionSchema.index({ userId: 1, dedupeHash: 1 }, { sparse: true });

export interface IUdhaar extends Document {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  transactionId?: Types.ObjectId;
  counterpartyName: string;
  description: string;
  amountOwed: number;
  personalShare: number;
  settled: boolean;
  settledAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const UdhaarSchema = new Schema<IUdhaar>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    transactionId: { type: Schema.Types.ObjectId, ref: 'Transaction' },
    counterpartyName: { type: String, required: true, trim: true, maxlength: 64, default: 'Friend' },
    description: { type: String, required: true, trim: true, maxlength: 140 },
    amountOwed: { type: Number, required: true, min: 1 },
    personalShare: { type: Number, required: true, default: 0, min: 0 },
    settled: { type: Boolean, default: false, index: true },
    settledAt: { type: Date },
  },
  { timestamps: true }
);

UdhaarSchema.index({ userId: 1, settled: 1, createdAt: -1 });

export const UserModel: Model<IUser> =
  (mongoose.models.User as Model<IUser>) || mongoose.model<IUser>('User', UserSchema);

export const EnvelopeModel: Model<IEnvelope> =
  (mongoose.models.Envelope as Model<IEnvelope>) ||
  mongoose.model<IEnvelope>('Envelope', EnvelopeSchema);

export const TransactionModel: Model<ITransaction> =
  (mongoose.models.Transaction as Model<ITransaction>) ||
  mongoose.model<ITransaction>('Transaction', TransactionSchema);

export const UdhaarModel: Model<IUdhaar> =
  (mongoose.models.Udhaar as Model<IUdhaar>) || mongoose.model<IUdhaar>('Udhaar', UdhaarSchema);
