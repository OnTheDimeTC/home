const easternClock = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York', year: 'numeric', month: '2-digit',
  day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
});

export function orderedSchedule(items) {
  return items.filter(({ start }) => /^([01]\d|2[0-3]):[0-5]\d$/.test(start))
    .sort((a, b) => a.start.localeCompare(b.start));
}

export function scheduleStatus(items, eventDate, instant = new Date()) {
  const parts = Object.fromEntries(easternClock.formatToParts(instant).map(({ type, value }) => [type, value]));
  const date = [parts.year, parts.month, parts.day].join('-');
  if (date !== eventDate) return null;

  const time = parts.hour + ':' + parts.minute;
  const upcoming = items.find(item => item.start > time)?.start;
  return {
    now: items.filter(item => item.start === time || (item.start < time && time < item.end)),
    next: items.filter(item => item.start === upcoming)
  };
}

export function displayTime(value) {
  const [hour, minute] = value.split(':').map(Number);
  return (hour % 12 || 12) + ':' + String(minute).padStart(2, '0') + (hour < 12 ? ' AM' : ' PM');
}
