import type { FilterFn } from './filter-types'
import { COLLECTION_FILTERS } from './filters-collections'
import { ENCODING_FILTERS } from './filters-encoding'
import { HTML_FILTERS } from './filters-html'
import { NUMBER_FILTERS } from './filters-numbers'
import { TEXT_FILTERS } from './filters-text'
import { TIME_FILTERS } from './filters-time'

/**
 * Every filter Brevo documents (help.brevo.com, « Modify the output of a variable using
 * filters », Pongo2 list plus Brevo's own), except `aes_128`, `aes_192` and `aes_256`.
 */
export const FILTERS: Readonly<Record<string, FilterFn>> = Object.freeze({
  ...TEXT_FILTERS,
  ...HTML_FILTERS,
  ...NUMBER_FILTERS,
  ...COLLECTION_FILTERS,
  ...TIME_FILTERS,
  ...ENCODING_FILTERS,
})

export const hasFilter = (name: string) => Object.hasOwn(FILTERS, name)
