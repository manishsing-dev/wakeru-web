import apiClient, { ApiResponse } from './client';

export interface NotificationActionButton {
  label?: string;
  action?: string;
  value?: string;
  actionUrl?: string;
  icon?: string;
  style?: 'primary' | 'secondary' | 'danger' | string;
}

export interface NotificationItem {
  _id: string;
  id?: string;
  notificationId?:string;
  userId: string;
  type: string;
  title: string;
  message: string;
  data?: Record<string, unknown>;
  actionUrl?: string;
  deepLink?: string;
  isActionable?: boolean;
  actionButtons?: NotificationActionButton[];
  category?: string;
  priority?: string;
  isRead: boolean;
  read?: boolean;
  createdAt: string;
}

export const notificationsApi = {
  getNotifications: async (params?: {
    page?: number;
    limit?: number;
    unreadOnly?: boolean;
    type?: string;
  }): Promise<
    ApiResponse<{
      notifications: NotificationItem[];
      unreadCount?: number;
      viewerId?:string;
      asOf?:string;
      pagination?: { total?: number; page: number; limit: number; hasMore?: boolean };
    }>
  > => {
    return apiClient.get('/notifications', { params });
  },

  getUnreadCount: async (): Promise<ApiResponse<{ unreadCount: number }>> => {
    return apiClient.get('/notifications/unread-count');
  },

  getNotificationStats: async (): Promise<
    ApiResponse<{ stats: Record<string, unknown> }>
  > => {
    return apiClient.get('/notifications/stats');
  },

  markAsRead: async (notificationId: string): Promise<ApiResponse<{notification:{_id:string;id:string;notificationId?:string;userId:string;isRead:boolean;readAt:string|null}}>> => {
    return apiClient.post(`/notifications/${notificationId}/read`);
  },

  markAsReadByType: async (type: string): Promise<ApiResponse<void>> => {
    return apiClient.post('/notifications/read-by-type', { type });
  },

  markAllAsRead: async (): Promise<ApiResponse<void>> => {
    return apiClient.post('/notifications/read-all');
  },

  deleteNotification: async (
    notificationId: string,
  ): Promise<ApiResponse<void>> => {
    return apiClient.delete(`/notifications/${notificationId}`);
  },

  clearAll: async (): Promise<ApiResponse<void>> => {
    return apiClient.delete('/notifications/clear-all');
  },

  deleteAll: async (): Promise<ApiResponse<void>> => {
    return apiClient.delete('/notifications');
  },

  deleteOld: async (days = 30): Promise<ApiResponse<void>> => {
    return apiClient.post('/notifications/delete-old', { days });
  },

  checkAdminPermission: async (): Promise<
    ApiResponse<{
      isOwner: boolean;
      role: string;
      canBroadcast: boolean;
      adminEmail?: string;
    }>
  > => {
    return apiClient.get('/notifications/admin/check-permission');
  },

  broadcastUpdate: async (payload: {
    version?: string;
    title?: string;
    message?: string;
    link: string;
    forceUpdate?: boolean;
  }): Promise<
    ApiResponse<{
      version: string;
      title: string;
      link: string;
      broadcastedAt: string;
    }>
  > => {
    return apiClient.post('/notifications/admin/broadcast-update', payload);
  },
};
