import apiClient, { ApiResponse } from './client';
import type {
  BlueprintVisibility,
  CloneBlueprintInput,
  CloneBlueprintResponse,
  CommunityBlueprint,
  CommunityFeedFilters,
  PublishBlueprintInput,
} from '@/types/community.types';

export interface TemplatePreview {
  previewId: string;
  totalBudget: number;
  currency: string;
  dayCount: number;
  activityCount: number;
  expenseCount: number;
}

export interface CommunityFeedPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasMore: boolean;
}

export const communityApi = {
  publishFromTrip: async (
    tripId: string,
    payload: PublishBlueprintInput,
  ): Promise<ApiResponse<{ blueprint: CommunityBlueprint }>> => {
    return apiClient.post(`/community/blueprints/from-trip/${tripId}`, payload);
  },

  getFeed: async (
    filters?: CommunityFeedFilters,
  ): Promise<
    ApiResponse<{
      blueprints: CommunityBlueprint[];
      pagination: CommunityFeedPagination;
    }>
  > => {
    return apiClient.get('/community/blueprints', {
      params: filters as Record<string, string | number | boolean | undefined>,
    });
  },

  getMine: async (): Promise<
    ApiResponse<{ blueprints: CommunityBlueprint[] }>
  > => {
    return apiClient.get('/community/blueprints/mine');
  },

  getBySlug: async (
    slug: string,
  ): Promise<ApiResponse<{ blueprint: CommunityBlueprint }>> => {
    return apiClient.get(`/community/blueprints/${encodeURIComponent(slug)}`);
  },

  previewCopy: async (slug: string, payload: CloneBlueprintInput): Promise<ApiResponse<TemplatePreview>> =>
    apiClient.post('/community/blueprints/' + encodeURIComponent(slug) + '/preview', payload),

  cloneBlueprint: async (
    slug: string,
    payload: CloneBlueprintInput,
  ): Promise<ApiResponse<CloneBlueprintResponse>> => {
    return apiClient.post(
      `/community/blueprints/${encodeURIComponent(slug)}/clone`,
      { ...payload, idempotencyKey: undefined },
      { idempotencyKey: payload.idempotencyKey },
    );
  },

  updateVisibility: async (
    slug: string,
    visibility: BlueprintVisibility,
  ): Promise<ApiResponse<{ blueprint: CommunityBlueprint }>> => {
    return apiClient.patch(
      `/community/blueprints/${encodeURIComponent(slug)}/visibility`,
      { visibility },
    );
  },

  deleteBlueprint: async (slug: string): Promise<ApiResponse<void>> => {
    return apiClient.delete(
      `/community/blueprints/${encodeURIComponent(slug)}`,
    );
  },
};
