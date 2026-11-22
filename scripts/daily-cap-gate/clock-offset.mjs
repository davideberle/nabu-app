// PL17 harness only (never product code): shifts this Node process's wall clock by DAILY_CLOCK_OFFSET_MS so an isolated
// Family server (or meter) lives just before Zurich midnight while Chrome keeps the real clock. Only "now" moves
// (Date.now(), new Date(), Date()); every other Date behavior is the real one. Durations are unchanged.
const offset = Number(process.env.DAILY_CLOCK_OFFSET_MS || 0);
if (offset) {
  const RealDate = Date;
  const realNow = RealDate.now.bind(RealDate);
  const shiftedNow = () => realNow() + offset;
  globalThis.Date = new Proxy(RealDate, {
    construct(target, args, newTarget) {
      return Reflect.construct(target, args.length === 0 ? [shiftedNow()] : args, newTarget === globalThis.Date ? target : newTarget);
    },
    apply() {
      return new RealDate(shiftedNow()).toString();
    },
    get(target, prop, receiver) {
      if (prop === "now") return shiftedNow;
      return Reflect.get(target, prop, target);
    },
  });
}
