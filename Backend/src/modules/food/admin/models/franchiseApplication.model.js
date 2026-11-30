import mongoose from 'mongoose';
import { normalizeModules, DEFAULT_FEES, DEFAULT_COMMISSIONS } from '../services/franchisePlan.js';

const documentSchema = new mongoose.Schema({
    key: { type: String, required: true },
    label: { type: String, required: true },
    url: { type: String, required: true },
}, { _id: false });

const franchiseApplicationSchema = new mongoose.Schema({
    // Step 1 — Business Details (dynamic fields from admin config)
    applicantName: { type: String, required: true, trim: true },
    email: { type: String, required: true, trim: true, lowercase: true },
    phone: { type: String, required: true, trim: true },
    companyName: { type: String, trim: true },
    businessType: { type: String, trim: true },       // proprietorship, pvt ltd, etc.
    investmentRange: { type: String, trim: true },    // e.g. "5-10 Lakhs"
    experience: { type: String, trim: true },
    additionalFields: { type: Map, of: String, default: {} }, // extra dynamic fields

    // Step 2 — Location (map-driven)
    state: { type: String, required: true, trim: true },
    city: { type: String, required: true, trim: true },
    area: { type: String, trim: true },
    pincode: { type: String, trim: true },
    coordinates: {
        lat: { type: Number },
        lng: { type: Number },
    },
    zoneId: { type: mongoose.Schema.Types.ObjectId, ref: 'FoodZone', default: null },
    hasZoneConflict: { type: Boolean, default: false, index: true },
    conflictDetails: {
        existingFranchiseId: { type: mongoose.Schema.Types.ObjectId, ref: 'FranchiseApplication', default: null },
        existingFranchiseName: { type: String, default: '' },
        conflictType: { type: String, default: '' },
        conflictMessage: { type: String, default: '' },
    },
    // The TAXI zone this franchise owns (only for franchises that hold the taxi module)
    taxiZoneId: { type: mongoose.Schema.Types.ObjectId, ref: 'TaxiZone', default: null, index: true },
    subAdminId: { type: mongoose.Schema.Types.ObjectId, ref: 'FoodAdmin', default: null },
    // Pricing territory (zone-wise joining fee / deposit / commission). Null for franchises created before territories.
    territoryId: { type: mongoose.Schema.Types.ObjectId, ref: 'FranchiseTerritory', default: null, index: true },
    // 'admin' = created manually by a super admin, 'application' = came through the public form
    origin: { type: String, enum: ['admin', 'application'], default: 'application' },

    // 'food' and/or 'taxi' (legacy taxiDriver/taxiFleet/... values are normalized to 'taxi' on save)
    selectedModules: { type: [String], default: ['food'] },

    // Step 3 — Documents
    documents: [documentSchema],

    // Financial & Commission Settings
    commissionRate: { type: Number, default: 10, min: 0, max: 100 },
    royaltyFeeRate: { type: Number, default: 2, min: 0, max: 100 },
    payoutCycle: { type: String, enum: ['weekly', 'biweekly', 'monthly'], default: 'weekly' },
    minPayoutThreshold: { type: Number, default: 5000, min: 0 },
    franchiseFee: { type: Number, default: DEFAULT_FEES.food, min: 0 },
    franchiseFeeStatus: {
        type: String,
        enum: ['pending', 'paid', 'waived', 'refund_due', 'refunded'],
        default: 'pending',
        index: true,
    },
    franchiseFeePaidAt: { type: Date, default: null },
    franchiseFeePaymentDetails: {
        transactionId: { type: String, trim: true, default: '' },
        razorpayOrderId: { type: String, trim: true, default: '' },
        razorpayOrderAmountPaise: { type: Number, default: 0 },   // amount the server put on the Razorpay order
        paymentMethod: { type: String, trim: true, default: '' },
        receiptUrl: { type: String, trim: true, default: '' },
        paidAmount: { type: Number, default: 0 },
        submittedAt: { type: Date, default: null },
        notes: { type: String, trim: true, default: '' },
    },
    // Three keys only: food-only, taxi-only, or both (combined). See services/franchisePlan.js
    moduleCommissions: {
        food: { type: Number, default: DEFAULT_COMMISSIONS.food, min: 0, max: 100 },
        taxi: { type: Number, default: DEFAULT_COMMISSIONS.taxi, min: 0, max: 100 },
        both: { type: Number, default: DEFAULT_COMMISSIONS.both, min: 0, max: 100 },
    },
    moduleFranchiseFees: {
        food: { type: Number, default: DEFAULT_FEES.food, min: 0 },
        taxi: { type: Number, default: DEFAULT_FEES.taxi, min: 0 },
        both: { type: Number, default: DEFAULT_FEES.both, min: 0 },
    },
    paymentAccountInfo: {
        bankName: { type: String, default: '', trim: true },
        accountNumber: { type: String, default: '', trim: true },
        ifscCode: { type: String, default: '', trim: true },
        upiId: { type: String, default: '', trim: true },
        accountHolderName: { type: String, default: '', trim: true },
        // When the payee details last changed. The admin's payout screen flags a payout
        // requested soon after a change: the usual sign of a taken-over login.
        updatedAt: { type: Date, default: null },
    },

    // Wallet & Payout System
    walletBalance: { type: Number, default: 0 },
    // Exact wallet in paise (engine v2). walletBalance mirrors it in rupees for older readers.
    walletBalancePaise: { type: Number, default: undefined },
    // Bumped by every ledger posting so concurrent postings for one franchise conflict and retry (see franchiseLedger.service)
    ledgerSeq: { type: Number, default: 0 },
    payoutRequests: [{
        requestId: { type: String },
        amount: { type: Number, required: true },
        payoutMethod: { type: String, enum: ['bank', 'upi'], default: 'bank' },
        accountDetails: {
            bankName: { type: String, default: '' },
            accountNumber: { type: String, default: '' },
            ifscCode: { type: String, default: '' },
            upiId: { type: String, default: '' },
            accountHolderName: { type: String, default: '' },
        },
        // cancelled = withdrawn by the partner before the admin acted
        status: { type: String, enum: ['pending', 'approved', 'rejected', 'cancelled'], default: 'pending' },
        requestedAt: { type: Date, default: Date.now },
        processedAt: { type: Date, default: null },
        adminNote: { type: String, default: '' },
        transactionId: { type: String, default: '' },
    }],

    // Restaurant / Order Refund Requests
    refundRequests: [{
        id: { type: String },
        orderId: { type: String, required: true },
        customerName: { type: String, default: '' },
        customerPhone: { type: String, default: '' },
        merchantName: { type: String, default: '' },
        amount: { type: Number, required: true },
        reason: { type: String, default: '' },
        method: { type: String, default: 'UPI / Original Account' },
        // claimed_from_admin = waiting for the admin; approved_by_admin = reimbursed to the wallet;
        // cancelled = withdrawn by the partner. pending / processed are from the previous raydo.in.
        status: { type: String, enum: ['pending', 'claimed_from_admin', 'approved_by_admin', 'processed', 'rejected', 'cancelled'], default: 'pending' },
        claimReason: { type: String, default: '' },
        claimedAt: { type: Date, default: null },
        requestedTime: { type: Date, default: Date.now },
        processedAt: { type: Date, default: null },
        // Evidence the partner gives that it paid the customer (franchiseRefundClaims.service.js)
        orderMongoId: { type: mongoose.Schema.Types.ObjectId, default: null },
        paidVia: { type: String, enum: ['upi', 'bank', 'cash', ''], default: '' },
        paymentReference: { type: String, default: '' },
        adminNote: { type: String, default: '' },
        decidedAt: { type: Date, default: null },
    }],

    // Account control (admin): suspended = login blocked; archived = soft-deleted (kept for history)
    // terminated = franchise agreement ended: login locked for good, no new orders/rides are assigned, deposit can be settled
    accountStatus: { type: String, enum: ['active', 'suspended', 'terminated'], default: 'active', index: true },
    terminatedAt: { type: Date, default: null },
    terminationReason: { type: String, default: '' },
    suspendReason: { type: String, default: '' },
    suspendedAt: { type: Date, default: null },
    archived: { type: Boolean, default: false, index: true },
    archivedAt: { type: Date, default: null },

    // Status & Admin Review
    status: {
        type: String,
        enum: ['pending', 'under_review', 'approved', 'rejected'],
        default: 'pending',
        index: true,
    },
    adminNote: { type: String, trim: true },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null },

    // Support & Inquiries
    supportMessages: [{
        messageId: { type: String },
        subject: { type: String, default: 'General Inquiry' },
        message: { type: String, required: true },
        priority: { type: String, enum: ['low', 'medium', 'normal', 'high', 'urgent'], default: 'normal' },
        sender: { type: String, enum: ['partner', 'admin'], default: 'partner' },
        status: { type: String, enum: ['open', 'pending', 'in_progress', 'replied', 'resolved'], default: 'pending' },
        reply: { type: String, default: '' },
        createdAt: { type: Date, default: Date.now },
        updatedAt: { type: Date, default: Date.now }
    }],

    // Requests sent by the partner that need an admin decision (zone change, closing the account)
    changeRequests: [{
        requestId: { type: String, required: true },
        type: { type: String, enum: ['zone_change', 'deactivate'], required: true },
        status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },
        reason: { type: String, default: '' },
        requestedTerritoryId: { type: mongoose.Schema.Types.ObjectId, ref: 'FranchiseTerritory', default: null },
        adminNote: { type: String, default: '' },
        requestedAt: { type: Date, default: Date.now },
        decidedAt: { type: Date, default: null },
        decidedBy: { type: mongoose.Schema.Types.ObjectId, default: null },
    }],

    // Tracking
    applicationId: { type: String, unique: true, sparse: true }, // readable ID like FRN-2024-0001
    ipAddress: { type: String },

}, {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
});

// Keep modules clean ('food' | 'taxi')
franchiseApplicationSchema.pre('validate', function (next) {
    this.selectedModules = normalizeModules(this.selectedModules);
    next();
});

// Readable applicationId from an atomic counter (no duplicates under load, none reused after deletes)
const franchiseCounterSchema = new mongoose.Schema({ _id: String, seq: { type: Number, default: 0 } }, { collection: 'franchise_counters' });
const FranchiseCounter = mongoose.models.FranchiseCounter || mongoose.model('FranchiseCounter', franchiseCounterSchema);

franchiseApplicationSchema.pre('save', async function (next) {
    if (!this.applicationId) {
        const year = new Date().getFullYear();
        const key = `FRN-${year}`;
        // First use of the year: start after the highest id already issued (covers applications created before the counter existed)
        if (!(await FranchiseCounter.exists({ _id: key }))) {
            const last = await mongoose.model('FranchiseApplication')
                .findOne({ applicationId: new RegExp(`^${key}-`) }).sort({ applicationId: -1 }).select('applicationId').lean();
            const start = last ? parseInt(String(last.applicationId).split('-')[2], 10) || 0 : 0;
            await FranchiseCounter.updateOne({ _id: key }, { $setOnInsert: { seq: start } }, { upsert: true }).catch(() => {});
        }
        const counter = await FranchiseCounter.findOneAndUpdate({ _id: key }, { $inc: { seq: 1 } }, { new: true });
        this.applicationId = `FRN-${year}-${String(counter.seq).padStart(4, '0')}`;
    }
    next();
});

franchiseApplicationSchema.index({ status: 1, createdAt: -1 });
franchiseApplicationSchema.index({ phone: 1 });

const FranchiseApplication = mongoose.model('FranchiseApplication', franchiseApplicationSchema);
export default FranchiseApplication;
