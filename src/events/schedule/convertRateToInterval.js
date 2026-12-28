const MINUTE = 60
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

// a cron expression can only express a rate which divides the next larger unit
// evenly, e.g. every 15 minutes, but not every 45 or 90 minutes. Returns the
// interval in seconds for the other rates, and null otherwise.
// (string) => number | null
export default function convertRateToInterval(scheduleEvent) {
  const [, value, unit] = scheduleEvent.match(/^rate\((\d+) (minute|hour|day)s?\)$/) ?? []
  const number = Number(value)

  // e.g. a cron expression, or rate(0 minutes)
  if (!number) {
    return null
  }

  switch (unit) {
    case "minute": {
      return HOUR % (number * MINUTE) === 0 ? null : number * MINUTE
    }

    case "hour": {
      return DAY % (number * HOUR) === 0 ? null : number * HOUR
    }

    // the months have different lengths
    default: {
      return number === 1 ? null : number * DAY
    }
  }
}
