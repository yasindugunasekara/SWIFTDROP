// Partner API quickstart commands for each shell a merchant is likely to use.
// Each shell quotes and continues lines differently, so one curl line can't
// be pasted everywhere: PowerShell aliases `curl` to Invoke-WebRequest and has
// no backslash continuation, and cmd.exe does not understand single quotes.

export type Shell = 'unix' | 'powershell' | 'cmd';

export const shells: { id: Shell; label: string }[] = [
  { id: 'unix', label: 'macOS / Linux' },
  { id: 'powershell', label: 'Windows PowerShell' },
  { id: 'cmd', label: 'Windows CMD' },
];

export const sampleOrder = {
  senderName: 'Warehouse', senderPhone: '+94112345678',
  pickupAddress: '120 Union Place, Colombo 02',
  recipientName: 'Nimal Perera', recipientPhone: '+94770000000',
  deliveryAddress: '45 Kandy Road, Kadawatha',
  weightKg: 1.5,
};

const PLACEHOLDER_KEY = 'sw_live_YOUR_KEY';

export function detectShell(userAgent: string): Shell {
  return /Windows/i.test(userAgent) ? 'powershell' : 'unix';
}

export function quickstartCommand(shell: Shell, origin: string, apiKey = PLACEHOLDER_KEY): string {
  const url = `${origin}/api/v1/merchant/partner/orders`;
  const entries = Object.entries(sampleOrder);

  if (shell === 'powershell') {
    // Works in Windows PowerShell 5.1 and PowerShell 7 on any OS.
    const fields = entries.map(([key, value]) => `  ${key} = ${typeof value === 'number' ? value : `"${value}"`}`);
    return [
      '$body = @{', ...fields, '} | ConvertTo-Json', '',
      `Invoke-RestMethod -Method Post -Uri "${url}" \``,
      `  -Headers @{ "X-API-Key" = "${apiKey}" } \``,
      '  -ContentType "application/json" -Body $body',
    ].join('\n');
  }

  if (shell === 'cmd') {
    // curl.exe ships with Windows 10 and 11. Quotes inside the body are escaped.
    const body = JSON.stringify(sampleOrder).replace(/"/g, '\\"');
    return [
      `curl.exe -X POST "${url}" ^`,
      `  -H "X-API-Key: ${apiKey}" ^`,
      '  -H "Content-Type: application/json" ^',
      `  -d "${body}"`,
    ].join('\n');
  }

  const body = JSON.stringify(sampleOrder, null, 2).replace(/\n/g, '\n  ');
  return [
    `curl -X POST ${url} \\`,
    `  -H "X-API-Key: ${apiKey}" \\`,
    '  -H "Content-Type: application/json" \\',
    `  -d '${body}'`,
  ].join('\n');
}
