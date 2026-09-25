/**
 * Bin search and filtering.
 *
 * Queries are split into whitespace-separated terms; a bin matches when every
 * term appears (case- and accent-insensitive) in its name, contents, category,
 * notes or tags. A term like "2x3" also matches the bin's footprint and "3u"
 * its height, so "m3" finds "M3 Screws", "M3 Nuts" and "M3 Washers".
 */
import type { Bin } from '@/types/layout';

export interface BinFilter {
  query: string;
  /** Only bins in one of these categories (empty = any). */
  categories: readonly string[];
  /** Only bins carrying every one of these tags (empty = any). */
  tags: readonly string[];
}

export const EMPTY_FILTER: BinFilter = { query: '', categories: [], tags: [] };

export function normalizeText(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase();
}

export function tokenize(query: string): string[] {
  return normalizeText(query)
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean);
}

function haystack(bin: Bin): string {
  return normalizeText(
    [bin.name, bin.contents, bin.category, bin.notes, bin.tags.join(' ')].join('\n'),
  );
}

const SIZE_TERM = /^(\d+)\s*[x×*]\s*(\d+)$/;
const HEIGHT_TERM = /^(\d+)u$/;

function termMatches(bin: Bin, text: string, term: string): boolean {
  if (text.includes(term)) return true;
  const size = SIZE_TERM.exec(term);
  if (size) {
    const a = Number(size[1]);
    const b = Number(size[2]);
    return (bin.w === a && bin.d === b) || (bin.w === b && bin.d === a);
  }
  const height = HEIGHT_TERM.exec(term);
  if (height) return bin.h === Number(height[1]);
  return false;
}

export function binMatchesQuery(bin: Bin, query: string): boolean {
  const terms = tokenize(query);
  if (terms.length === 0) return true;
  const text = haystack(bin);
  return terms.every((t) => termMatches(bin, text, t));
}

export function binMatchesFilter(bin: Bin, filter: BinFilter): boolean {
  if (filter.categories.length > 0) {
    const cat = normalizeText(bin.category);
    if (!filter.categories.some((c) => normalizeText(c) === cat)) return false;
  }
  if (filter.tags.length > 0) {
    const tags = new Set(bin.tags.map(normalizeText));
    if (!filter.tags.every((t) => tags.has(normalizeText(t)))) return false;
  }
  return binMatchesQuery(bin, filter.query);
}

export function isFilterActive(filter: BinFilter): boolean {
  return filter.query.trim() !== '' || filter.categories.length > 0 || filter.tags.length > 0;
}

export function filterBins(bins: readonly Bin[], filter: BinFilter): Bin[] {
  if (!isFilterActive(filter)) return bins.slice();
  return bins.filter((b) => binMatchesFilter(b, filter));
}

export interface Facet {
  value: string;
  count: number;
}

/** Distinct categories with counts, most common first. Empty categories are skipped. */
export function collectCategories(bins: readonly Bin[]): Facet[] {
  return collect(bins.map((b) => (b.category.trim() ? [b.category.trim()] : [])));
}

/** Distinct tags with counts, most common first. */
export function collectTags(bins: readonly Bin[]): Facet[] {
  return collect(bins.map((b) => b.tags));
}

function collect(groups: readonly (readonly string[])[]): Facet[] {
  const counts = new Map<string, Facet>();
  for (const group of groups) {
    for (const value of group) {
      const key = normalizeText(value);
      const existing = counts.get(key);
      if (existing) existing.count++;
      else counts.set(key, { value, count: 1 });
    }
  }
  return [...counts.values()].sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
}

/** Sort bins for list display: by position (row, then column). */
export function sortBinsByPosition(bins: readonly Bin[]): Bin[] {
  return bins.slice().sort((a, b) => a.y - b.y || a.x - b.x);
}
