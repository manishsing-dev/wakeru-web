/** Both authenticated service-list APIs declare the same successful data-array
 * envelope. Malformed responses must not become a successful empty directory. */
export function requireVendorServiceDirectory<T>(raw: unknown): T[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Service directory response could not be verified.');
  }
  const result = raw as { success?: unknown; data?: unknown };
  if (result.success !== true || !Array.isArray(result.data)) {
    throw new Error('Service directory response could not be verified.');
  }
  const ids = new Set<string>();
  for (const item of result.data) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new Error('Service directory response could not be verified.');
    }
    const { id } = item as { id?: unknown };
    if (typeof id !== 'string' || !id.trim() || ids.has(id)) {
      throw new Error('Service directory response could not be verified.');
    }
    ids.add(id);
  }
  return result.data as T[];
}

type DirectoryRead<T> = { data?: T[]; isSuccess: boolean; isError: boolean; isFetching: boolean };

/** Preserve the established nonempty primary/manage fallback. A zero count is
 * evidence only when both reads returned successfully; errors and in-flight
 * reads are deliberately distinct. */
export function vendorServiceDirectoryState<T>(primary: DirectoryRead<T>, managed: DirectoryRead<T>) {
  const rows = primary.data?.length ? primary.data : managed.data ?? [];
  const failed = primary.isError || managed.isError;
  const fetching = primary.isFetching || managed.isFetching;
  const verified = primary.isSuccess && managed.isSuccess;
  if (rows.length > 0) {
    return { rows, state: 'rows' as const, incomplete: !verified || failed, fetching };
  }
  return {
    rows,
    state: fetching ? 'loading' as const : verified && !failed ? 'empty' as const : 'unavailable' as const,
    incomplete: !verified || failed,
    fetching,
  };
}

/** A private catalog count describes saved services, not public bookability. */
export function vendorCatalogServiceCount(read: DirectoryRead<unknown>): number | 'Checking…' | 'Unavailable' {
  if (read.isSuccess && Array.isArray(read.data)) return read.data.length;
  return read.isFetching ? 'Checking…' : 'Unavailable';
}
