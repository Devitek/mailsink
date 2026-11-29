import { describe, expect, it } from 'vitest'
import { renderTemplate } from '../render'

// Date filters with Go layouts (help.brevo.com, « Modify the output of a variable using
// filters », « Date variable »).

const now = new Date('2025-03-11T14:10:20.823Z')
const r = (source: string, timeZone = 'Europe/Paris') =>
  renderTemplate(source, { params: { d: '2021-03-09T10:00:00Z' }, contact: {}, now, timeZone })

describe('Brevo template language: time', () => {
  it('prints time_now in the workspace zone, Go style', () => {
    expect(r('Today is {{ time_now }}')).toBe('Today is 2025-03-11 15:10:20.823 +0100 CET')
    expect(r('{{ time_now }}', 'UTC')).toBe('2025-03-11 14:10:20.823 +0000 UTC')
    expect(r('Today is {{ time_now|date:"Monday, Jan 2, 2006" }}')).toBe(
      'Today is Tuesday, Mar 11, 2025',
    )
    expect(r('{{ time_now|date:"02/01/2006" }} {{ time_now|date:"01" }}')).toBe('11/03/2025 03')
    expect(r('{{ time_now|date:"3:04PM" }} {{ time_now|time_unix }}')).toBe('3:10PM 1741702220')
  })

  it('parses dates and formats them', () => {
    expect(
      r('{{ "14:01 01/06/2018"|time_parse:"15:04 02/01/2006"|date:"Mon Jan 2 15:04:05 2006" }}'),
    ).toBe('Fri Jun 1 14:01:00 2018')
    expect(r('{{ "14:01 01/06/2018"|time_parse:"15:04 02/01/2006"|time_add_date: "1,2,3" }}')).toBe(
      '2019-08-04 14:01:00 +0000 UTC',
    )
    expect(
      r('{{ "14:01 01/06/2018"|time_parse:"15:04 02/01/2006"|time_in_location: "Europe/Berlin" }}'),
    ).toBe('2018-06-01 16:01:00 +0200 CEST')
    expect(r('{{ params.d|time_parse_rfc3339|date:"2006-01-02" }}')).toBe('2021-03-09')
    expect(r('{{ "2:30 pm +0100"|time_parse:"3:04 pm -0700"|date:"15:04 -07:00" }}')).toBe(
      '14:30 +01:00',
    )
  })

  it('localizes names and adds durations', () => {
    const parse = '"14:01 01/06/2018"|time_parse:"15:04 02/01/2006"'
    expect(r(`{{ ${parse}|date_i18n:"en,Monday" }}`)).toBe('Friday')
    expect(r(`{{ ${parse}|date_i18n:"de,Monday" }}`)).toBe('Freitag')
    expect(r(`{{ ${parse}|time_add_duration:"1h2m3s"|date:"15:04:05" }}`)).toBe('15:03:03')
    expect(r('{% now "2006" %}')).toBe('2025')
  })
})
