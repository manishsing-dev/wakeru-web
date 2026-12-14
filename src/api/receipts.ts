import apiClient, { ApiResponse } from './client';

export type ReceiptStatus =
  | 'UPLOADED'
  | 'PROCESSING'
  | 'COMPLETED'
  | 'FAILED'
  | 'REVIEWED';

export interface ReceiptExtractedItem {
  name: string;
  category?: string;
  price: number;
  quantity?: number;
  confidence?: number;
}

export interface ReceiptImage {
  originalUrl?: string;
  thumbnailUrl?: string;
  processedUrl?: string;
  mimeType?: string;
  size?: number;
  width?: number;
  height?: number;
}

export interface ReceiptOcrData {
  processed?: boolean;
  confidence?: number;
  rawText?: string;
  extractedItems?: ReceiptExtractedItem[];
  merchantName?: string;
  merchantAddress?: string;
  date?: string;
  totalAmount?: number;
  taxAmount?: number;
  currency?: string;
  paymentMethod?: string;
  lineItemCount?: number;
  error?: string;
}

export interface ReceiptItem {
  _id?: string;
  id?: string;
  receiptId: string;
  userId?: string;
  tripId?: string;
  expenseId?: string;
  image?: ReceiptImage;
  ocrData?: ReceiptOcrData;
  lineItemCount?: number;
  status: ReceiptStatus;
  createdAt?: string;
  updatedAt?: string;
}

async function resolveUploadBlob(
  fileOrUrl: File | Blob | string,
): Promise<{ blob: Blob; filename: string }> {
  if (typeof File !== 'undefined' && fileOrUrl instanceof File) {
    return { blob: fileOrUrl, filename: fileOrUrl.name || `receipt-${Date.now()}.jpg` };
  }
  if (typeof Blob !== 'undefined' && fileOrUrl instanceof Blob) {
    return { blob: fileOrUrl, filename: `receipt-${Date.now()}.jpg` };
  }
  const uri = String(fileOrUrl);
  const extensionMatch = uri.match(/\.([a-zA-Z0-9]+)(\?.*)?$/);
  const rawExt = (
    extensionMatch ? extensionMatch[1].toLowerCase() : 'jpg'
  ).replace('jpeg', 'jpg');
  const ext = ['png', 'jpg', 'webp', 'heic'].includes(rawExt) ? rawExt : 'jpg';
  const res = await fetch(uri);
  const blob = await res.blob();
  return { blob, filename: `receipt-${Date.now()}.${ext}` };
}

export const receiptsApi = {
  uploadReceipt: async (
    fileOrUrl: File | Blob | string,
    tripId?: string,
    expenseId?: string,
  ): Promise<ApiResponse<{ receipt: ReceiptItem }>> => {
    const formData = new FormData();
    const { blob, filename } = await resolveUploadBlob(fileOrUrl);
    formData.append('receipt', blob, filename);
    if (tripId) formData.append('tripId', tripId);
    if (expenseId) formData.append('expenseId', expenseId);
    return apiClient.upload('/receipts/upload', formData);
  },

  getReceipts: async (params?: {
    page?: number;
    limit?: number;
    tripId?: string;
    status?: string;
    view?: 'summary' | 'full';
  }): Promise<ApiResponse<{ receipts: ReceiptItem[]; pagination?: Record<string, unknown> }>> => {
    return apiClient.get('/receipts', { params });
  },

  getTripReceipts: async (
    tripId: string,
    params?: { page?: number; limit?: number; view?: 'summary' | 'full' },
  ): Promise<ApiResponse<{ receipts: ReceiptItem[]; pagination?: Record<string, unknown> }>> => {
    return apiClient.get(`/receipts/trip/${tripId}`, { params });
  },

  getReceipt: async (
    receiptId: string,
  ): Promise<ApiResponse<{ receipt: ReceiptItem }>> => {
    return apiClient.get(`/receipts/${receiptId}`);
  },

  updateReceipt: async (
    receiptId: string,
    data: { ocrData?: Partial<ReceiptOcrData>; status?: ReceiptStatus; message?: string },
  ): Promise<ApiResponse<{ receipt: ReceiptItem }>> => {
    return apiClient.put(`/receipts/${receiptId}`, data);
  },

  deleteReceipt: async (receiptId: string): Promise<ApiResponse<void>> => {
    return apiClient.delete(`/receipts/${receiptId}`);
  },

  reprocessReceipt: async (
    receiptId: string,
  ): Promise<ApiResponse<{ receipt: ReceiptItem }>> => {
    return apiClient.post(`/receipts/${receiptId}/reprocess`);
  },

  convertToExpense: async (
    receiptId: string,
    tripId: string,
  ): Promise<ApiResponse<{ expenseData: Record<string, unknown> }>> => {
    return apiClient.post(`/receipts/${receiptId}/convert`, { tripId });
  },

  validateReceiptExpense: async (payload: {
    tripId: string;
    amountMinor?: number;
    currency?: string;
    splits?: Array<{ amountMinor?: number; amountLocal?: number }>;
    receiptHash?: string;
  }): Promise<
    ApiResponse<{
      valid: boolean;
      duplicateDetected: boolean;
      existingExpense: {
        id: string;
        title: string;
        amountLocal: number;
        date: string;
      } | null;
      tripCurrency?: string;
    }>
  > => {
    return apiClient.post('/receipts/validate', payload);
  },
};

export const uploadApi = receiptsApi;
