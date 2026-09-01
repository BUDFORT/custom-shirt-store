import "server-only";
import { CheckoutError } from "../checkout/errors.ts";
import { checkedAdd, usd } from "../checkout/pricing/money.ts";
import type {
  CheckoutAddressDto,
  CheckoutCartItemDto,
  ShippingSummaryDto,
} from "../checkout/types.ts";

export const SHIPPING_V1_POLICY_VERSION = "stripe-checkout",
  USPS_GROUND_ADVANTAGE_V1 = "stripe-checkout",
  USPS_GROUND_ADVANTAGE_NAME = "Shipping selected in Stripe Checkout",
  SHIPPING_V1_FREE_THRESHOLD_CENTS = 0;
const regions = new Set([
  "AL",
  "AZ",
  "AR",
  "CA",
  "CO",
  "CT",
  "DE",
  "FL",
  "GA",
  "IA",
  "ID",
  "IL",
  "IN",
  "KS",
  "KY",
  "LA",
  "MA",
  "MD",
  "ME",
  "MI",
  "MN",
  "MO",
  "MS",
  "MT",
  "NC",
  "ND",
  "NE",
  "NH",
  "NJ",
  "NM",
  "NV",
  "NY",
  "OH",
  "OK",
  "OR",
  "PA",
  "RI",
  "SC",
  "SD",
  "TN",
  "TX",
  "UT",
  "VA",
  "VT",
  "WA",
  "WI",
  "WV",
  "WY",
  "DC",
]);
const stateNames: Record<string, string> = {
  ALABAMA: "AL",
  ARIZONA: "AZ",
  ARKANSAS: "AR",
  CALIFORNIA: "CA",
  COLORADO: "CO",
  CONNECTICUT: "CT",
  DELAWARE: "DE",
  FLORIDA: "FL",
  GEORGIA: "GA",
  IOWA: "IA",
  IDAHO: "ID",
  ILLINOIS: "IL",
  INDIANA: "IN",
  KANSAS: "KS",
  KENTUCKY: "KY",
  LOUISIANA: "LA",
  MASSACHUSETTS: "MA",
  MARYLAND: "MD",
  MAINE: "ME",
  MICHIGAN: "MI",
  MINNESOTA: "MN",
  MISSOURI: "MO",
  MISSISSIPPI: "MS",
  MONTANA: "MT",
  "NORTH CAROLINA": "NC",
  "NORTH DAKOTA": "ND",
  NEBRASKA: "NE",
  "NEW HAMPSHIRE": "NH",
  "NEW JERSEY": "NJ",
  "NEW MEXICO": "NM",
  NEVADA: "NV",
  "NEW YORK": "NY",
  OHIO: "OH",
  OKLAHOMA: "OK",
  OREGON: "OR",
  PENNSYLVANIA: "PA",
  "RHODE ISLAND": "RI",
  "SOUTH CAROLINA": "SC",
  "SOUTH DAKOTA": "SD",
  TENNESSEE: "TN",
  TEXAS: "TX",
  UTAH: "UT",
  VIRGINIA: "VA",
  VERMONT: "VT",
  WASHINGTON: "WA",
  WISCONSIN: "WI",
  "WEST VIRGINIA": "WV",
  WYOMING: "WY",
  "DISTRICT OF COLUMBIA": "DC",
  "WASHINGTON DC": "DC",
};
export type ShippingV1Item = CheckoutCartItemDto & {
  shippingClass?: "APPAREL" | "UNSUPPORTED" | null;
};
export type ShippingV1Quote = Readonly<{
  policyVersion: string;
  serviceId: string;
  serviceName: string;
  amountCents: number;
  currency: "USD";
  merchandiseSubtotalCents: number;
  discountCents: number;
  merchandiseSubtotalAfterDiscountCents: number;
  freeShippingThresholdCents: number;
  itemQuantityForRate: number;
  destination: { countryCode: "US"; region: string; eligibility: "ELIGIBLE" };
  summary: ShippingSummaryDto;
}>;
const upper = (value: string) =>
  value.trim().toUpperCase().replace(/[.,]/g, "").replace(/\s+/g, " ");
export function normalizeShippingDestination(
  address: CheckoutAddressDto,
): CheckoutAddressDto {
  if (upper(address.countryCode) !== "US")
    throw new CheckoutError(
      "ADDRESS_UNSUPPORTED",
      "Shipping is available only in the continental United States.",
      422,
    );
  const city = upper(address.city),
    region = stateNames[upper(address.region)] ?? upper(address.region);
  if (
    ["APO", "FPO", "DPO"].includes(city) ||
    ["AA", "AE", "AP"].includes(region)
  )
    throw new CheckoutError(
      "ADDRESS_UNSUPPORTED",
      "Shipping is unavailable for military mail destinations.",
      422,
    );
  if (!regions.has(region))
    throw new CheckoutError(
      "ADDRESS_UNSUPPORTED",
      "Shipping is available only in the continental United States.",
      422,
    );
  const postalCode = address.postalCode.trim();
  if (!/^\d{5}(?:-\d{4})?$/.test(postalCode))
    throw new CheckoutError(
      "ADDRESS_UNSUPPORTED",
      "Provide a valid U.S. ZIP code for shipping.",
      422,
    );
  return { ...address, countryCode: "US", region, postalCode };
}
/** Compatibility projection. Stripe Checkout owns shipping eligibility, choice and amount. */
export function quoteShippingV1(input: {
  shippingAddress: CheckoutAddressDto;
  items: ShippingV1Item[];
  merchandiseSubtotalCents: number;
  discountCents: number;
  requestedServiceId?: string;
}): ShippingV1Quote {
  const after = input.merchandiseSubtotalCents - input.discountCents;
  if (!Number.isSafeInteger(after) || after < 0)
    throw new CheckoutError(
      "PROVIDER_UNAVAILABLE",
      "Shipping pricing is unavailable.",
      503,
    );
  const quantity = input.items.reduce(
      (sum, item) => checkedAdd(sum, item.quantity),
      0,
    ),
    summary = {
      serviceId: USPS_GROUND_ADVANTAGE_V1,
      serviceName: USPS_GROUND_ADVANTAGE_NAME,
      amount: usd(0),
    };
  return Object.freeze({
    policyVersion: SHIPPING_V1_POLICY_VERSION,
    serviceId: USPS_GROUND_ADVANTAGE_V1,
    serviceName: USPS_GROUND_ADVANTAGE_NAME,
    amountCents: 0,
    currency: "USD" as const,
    merchandiseSubtotalCents: input.merchandiseSubtotalCents,
    discountCents: input.discountCents,
    merchandiseSubtotalAfterDiscountCents: after,
    freeShippingThresholdCents: SHIPPING_V1_FREE_THRESHOLD_CENTS,
    itemQuantityForRate: quantity,
    destination: {
      countryCode: "US" as const,
      region: "STRIPE_CHECKOUT",
      eligibility: "ELIGIBLE" as const,
    },
    summary,
  });
}
