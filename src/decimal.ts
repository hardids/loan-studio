// Use the decimal representation of the input, including exponential notation.
// All money amounts entering the calculation are nonnegative whole won.
function decimal(value: number) {
  const [mantissa, exponent = "0"] = String(value).split("e");
  const [whole, fraction = ""] = mantissa.split(".");
  const places = fraction.length - Number(exponent);
  const units = BigInt(whole + fraction);
  return places < 0
    ? { units: units * 10n ** BigInt(-places), places: 0 }
    : { units, places };
}

function display(units: bigint, places: number) {
  const sign = units < 0n ? "-" : "";
  const abs = units < 0n ? -units : units;
  const scale = 10n ** BigInt(places);
  const whole = (abs / scale).toLocaleString("ko-KR");
  const fraction = (abs % scale)
    .toString()
    .padStart(places, "0")
    .replace(/0+$/, "");
  return sign + whole + (fraction ? "." + fraction : "");
}

export function fmt(value: number) {
  if (Number.isInteger(value) || !Number.isFinite(value))
    return value.toLocaleString("ko-KR");
  const { units, places } = decimal(value);
  return display(units, places);
}

export function absoluteDifference(a: number, b: number) {
  const left = decimal(a),
    right = decimal(b);
  const places = Math.max(left.places, right.places);
  const delta =
    right.units * 10n ** BigInt(places - right.places) -
    left.units * 10n ** BigInt(places - left.places);
  return display(delta < 0n ? -delta : delta, places);
}

// Precompute the fraction once per rate. Round only after multiplying by balance.
export function roundedCharge(rate: number, divisor: 100 | 1200) {
  const { units, places } = decimal(rate);
  const denominator = BigInt(divisor) * 10n ** BigInt(places);
  const half = denominator / 2n;
  return (amount: number) =>
    Number((BigInt(amount) * units + half) / denominator);
}
