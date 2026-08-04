export const storeInfo = {
  name: "THREAD/FORM",
  contactEmail: "hello@threadform.example",
  contactIsPlaceholder: true,
  shipping: {
    freeThreshold: 100,
    announcement: "Free US shipping on orders over $100.",
    dispatchEstimate: "Estimated dispatch within 3–5 business days.",
  },
  returns: {
    standard: "Returns or exchanges accepted within 30 days of delivery for unworn and unwashed items in original condition.",
    customizedFuture: "Once customized-product ordering becomes available, customized products will be final sale except when damaged, defective, or produced incorrectly.",
  },
  draftNotice: "Draft policy for development purposes. Not legally reviewed or launch-ready.",
} as const;
