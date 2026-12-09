// Departments where the customer types their own size when ordering (shoes, clothes).
const SIZE_DEPARTMENTS = ['WOMEN', 'MEN', 'KIDS']

export function needsCustomerSize(storeCategory, product) {
  return SIZE_DEPARTMENTS.includes(storeCategory) && !(product?.sizeStock?.length > 0)
}
