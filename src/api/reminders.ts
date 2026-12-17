import apiClient, { ApiResponse } from './client';

export interface ReminderItem {
  _id: string;
  id?: string;
  userId: string;
  targetUserId?: string;
  tripId?: string;
  type: string;
  title: string;
  message: string;
  frequency?: string;
  customDays?: number;
  status: 'active' | 'paused' | 'completed' | 'cancelled' | string;
  nextSendAt?: string;
  nextTriggerAt?: string;
  targetUserName?: string;
  tripName?: string;
  metadata?: Record<string, unknown>;
  createdAt?: string;
  updatedAt?: string;
}

export const remindersApi = {
  getMyReminders: (params?: {
    status?: string;
    type?: string;
    tripId?: string;
    targetUserId?: string;
    page?: number;
    limit?: number;
  }): Promise<ApiResponse<{ reminders: ReminderItem[] }>> =>
    apiClient.get('/reminders', { params }),

  getIncomingReminders: (): Promise<ApiResponse<{ reminders: ReminderItem[] }>> =>
    apiClient.get('/reminders/incoming'),

  getTripReminders: (
    tripId: string,
  ): Promise<ApiResponse<{ reminders: ReminderItem[] }>> =>
    apiClient.get(`/reminders/trip/${tripId}`),

  create: (data: {
    targetUserId?: string;
    tripId?: string;
    type: string;
    title: string;
    message: string;
    frequency?: string;
    customDays?: number;
  }): Promise<ApiResponse<{ reminder: ReminderItem }>> =>
    apiClient.post('/reminders', data),

  createSettlementReminder: (data: {
    toUserId: string;
    amount: number;
    currency?: string;
    tripId?: string;
    expenseId?: string;
  }): Promise<ApiResponse<{ reminder: ReminderItem }>> =>
    apiClient.post('/reminders/settlement', data),

  createBudgetReminder: (data: {
    category: string;
    spentPercent: number;
    month?: string | Date;
  }): Promise<ApiResponse<{ reminder: ReminderItem }>> =>
    apiClient.post('/reminders/budget', {
      ...data,
      month:
        data.month instanceof Date ? data.month.toISOString() : data.month,
    }),

  complete: (reminderId: string): Promise<ApiResponse<{ reminder: ReminderItem }>> =>
    apiClient.patch(`/reminders/${reminderId}/complete`),

  pause: (reminderId: string): Promise<ApiResponse<{ reminder: ReminderItem }>> =>
    apiClient.patch(`/reminders/${reminderId}/pause`),

  resume: (reminderId: string): Promise<ApiResponse<{ reminder: ReminderItem }>> =>
    apiClient.patch(`/reminders/${reminderId}/resume`),

  cancel: (
    reminderId: string,
    reason?: string,
  ): Promise<ApiResponse<void>> =>
    apiClient.delete(`/reminders/${reminderId}`, { params: { reason } }),

  pingUser: (data: {
    targetUserId: string;
    amount?: number;
    tripName: string;
    message?: string;
    expenseTitle?: string;
  }): Promise<ApiResponse<{ message: string }>> =>
    apiClient.post('/reminders/ping', data),
};
