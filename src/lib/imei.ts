export function isValidImei(value: string): boolean {
  const imei = value.trim();
  if (!/^\d{15}$/.test(imei)) return false;

  const tac = imei.slice(0, 8);
  if (!/^\d{8}$/.test(tac) || /^0+$/.test(tac)) return false;

  let sum = 0;
  for (let index = 0; index < imei.length; index += 1) {
    let digit = Number(imei[index]);
    if (index % 2 === 1) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
  }
  return sum % 10 === 0;
}
