/** Numeric five-field cron, local time. Day-of-month and weekday follow standard OR semantics. */
export function parseCron(expression: string) {
  const fields = expression.trim().split(/\s+/);
  if (fields.length !== 5) throw new Error("Expected five cron fields");
  const sets = fields.map((field, i) => {
    const min = [0, 0, 1, 1, 0][i]!;
    const max = [59, 23, 31, 12, 7][i]!;
    const values = new Set<number>();
    for (const piece of field.split(",")) {
      const match = /^(\*|\d+)(?:-(\d+))?(?:\/(\d+))?$/.exec(piece);
      if (!match || (match[1] === "*" && match[2])) throw new Error("Invalid cron field " + piece);
      const from = match[1] === "*" ? min : Number(match[1]);
      const to = match[2] ? Number(match[2]) : match[1] === "*" || match[3] ? max : from;
      const step = Number(match[3] ?? 1);
      if (step < 1 || from < min || to > max || from > to)
        throw new Error("Invalid cron range " + piece);
      for (let n = from; n <= to; n += step) values.add(i === 4 && n === 7 ? 0 : n);
    }
    return values;
  });
  return (date: Date) => {
    const dom = sets[2]!.has(date.getDate()),
      dow = sets[4]!.has(date.getDay());
    return (
      sets[0]!.has(date.getMinutes()) &&
      sets[1]!.has(date.getHours()) &&
      sets[3]!.has(date.getMonth() + 1) &&
      (fields[2]!.startsWith("*") || fields[4]!.startsWith("*") ? dom && dow : dom || dow)
    );
  };
}
