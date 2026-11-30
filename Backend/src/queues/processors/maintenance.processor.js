import { logger } from '../../utils/logger.js';

/**
 * BullMQ processor for automated maintenance tasks.
 * @param {import('bullmq').Job} job
 */
export const processMaintenanceJob = async (job) => {
    const data = job?.data || {};
    const type = data.type || 'unknown';

    if (type === 'MANUAL_ASSIGN_EXPIRY') {
        // Runs in the API now (server.js), where the socket server is. A tick left
        // over in Redis from before the move is ignored.
        return { processed: false, type, jobId: job.id, movedToApi: true };
    }

    logger.info(`[BullMQ:maintenance] type=${type} jobId=${job.id}`);

    if (type === 'SUBSCRIPTION_EXPIRY_CHECK') {
        logger.info('[BullMQ:maintenance] SUBSCRIPTION_EXPIRY_CHECK skipped because restaurant billing has been removed.');
    }

    if (type === 'FSSAI_EXPIRY_CHECK') {
        try {
            const { syncExpiredFssaiNotifications } = await import('../../modules/food/restaurant/services/fssaiExpiry.service.js');
            const results = await syncExpiredFssaiNotifications();
            logger.info(`[BullMQ:maintenance] FSSAI_EXPIRY_CHECK complete. Total Expired: ${results.totalExpired}, Notifications: ${results.createdCount}`);
        } catch (err) {
            logger.error(`[BullMQ:maintenance] FSSAI_EXPIRY_CHECK failed: ${err.message}`);
            throw err;
        }
    }

    if (type === 'RESTAURANT_PAYOUT_CYCLE') {
        try {
            const { runAutoWithdrawals } = await import('../../modules/food/restaurant/services/payoutCycle.service.js');
            const s = await runAutoWithdrawals();
            logger.info(`[BullMQ:maintenance] RESTAURANT_PAYOUT_CYCLE ${s.cycleLabel}: ${s.created.length} filed, Rs ${s.total}`);
        } catch (err) {
            logger.error(`[BullMQ:maintenance] RESTAURANT_PAYOUT_CYCLE failed: ${err.message}`);
            throw err;
        }
    }

    if (type === 'STALE_SWEEP') {
        // Abandoned taxi rides stop blocking their driver and customer.
        try {
            const { sweepStaleRides } = await import('../../modules/taxi/services/staleRideSweep.js');
            await sweepStaleRides();
        } catch (err) {
            logger.error(`[BullMQ:maintenance] taxi stale ride sweep failed: ${err.message}`);
        }
    }

    if (type === 'FRANCHISE_EARNINGS_SWEEP') {
        try {
            const { runFranchiseEarningsSweep } = await import('../../modules/food/franchise/services/franchiseAttribution.service.js');
            const r = await runFranchiseEarningsSweep();
            logger.info(`[BullMQ:maintenance] FRANCHISE_EARNINGS_SWEEP ${JSON.stringify(r)}`);
        } catch (err) {
            logger.error(`[BullMQ:maintenance] franchise earnings sweep failed: ${err.message}`);
        }
    }

    return { processed: true, type, jobId: job.id };
};
