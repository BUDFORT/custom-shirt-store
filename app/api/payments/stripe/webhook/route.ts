import "server-only";
import { prisma } from "@/lib/prisma";
import { stripeWebhookConfig } from "@/lib/payments/stripe/config";
import { createPaymentReconciliationService } from "@/lib/payments/stripe/reconciliation-service";
import { createStripeWebhookHandler } from "@/lib/payments/stripe/webhook-handler";
import { createStripeWebhookGateway } from "@/lib/payments/stripe/webhook";
import { createWebhookService } from "@/lib/payments/stripe/webhook-service";

const service=createWebhookService(createStripeWebhookGateway(stripeWebhookConfig),createPaymentReconciliationService(prisma));
export const POST=createStripeWebhookHandler(service);
