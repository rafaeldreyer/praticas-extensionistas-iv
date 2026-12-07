// SQL timestamps have no offset. Preserve the PHP server's wall time.
export function departureTime(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::\d{2})?$/.exec(value)
  return match ? `${match[3]}/${match[2]}/${match[1]} às ${match[4]}:${match[5]}` : value
}

export function departureDate(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:[ T]|$)/.exec(value)
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value
}

export function departureHour(value: string) {
  const match = /^\d{4}-\d{2}-\d{2}[ T](\d{2}):(\d{2})(?::\d{2})?$/.exec(value)
  return match ? `${match[1]}:${match[2]}` : value
}

export function normalizeMileage(value: string): string {
  const normalized = value.trim().replace(',', '.')
  if (!/^(0|[1-9][0-9]{0,10})(\.[0-9])?$/.test(normalized)) {
    throw new Error('Informe uma quilometragem válida, sem separador de milhar e com até uma casa decimal. Ex.: 125,5.')
  }
  return normalized
}

export function formatMileage(value: number | string): string {
  return `${new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(Number(value))} km`
}
