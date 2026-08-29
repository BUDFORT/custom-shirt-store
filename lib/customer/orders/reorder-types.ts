export type CustomerReorderCandidateDto = Readonly<{
  orderItemId: string;
  variantId: string;
  designId: string | null;
  quantity: number;
  historicalName: string;
  historicalVariant: string;
  historicalColor: string;
  historicalSize: string;
  historicalUnitPriceCents: number;
}>;

export type CustomerReorderDto = Readonly<{
  orderId: string;
  items: ReadonlyArray<CustomerReorderCandidateDto>;
}>;
