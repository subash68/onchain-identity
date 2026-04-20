export function topicLabel(topic: bigint | number): string {
  const t = Number(topic)
  const MAP: Record<number, string> = {
    1: 'KYC',
    2: 'AML',
    3: 'Accredited Investor',
    10101000100000: 'Individual Investor',
    10101000100001: 'Basic Identity',
    10101000100002: 'Contact Address',
    10101000100003: 'Sovereign Identity',
    10101000100004: 'Politically Exposed Person',
    10101000200000: 'Institutional Investor',
    10101000200001: 'Institution Information',
    10101000200002: 'Institution Details',
    10101000200008: 'Legal Identification',
    10101000200009: 'Institutional Role',
    10101000300002: 'Country',
    10101000300003: 'AML Status',
    10101000300004: 'ETH Wallets',
    10101000300005: 'Bank Accounts',
    10101000300006: 'Crypto Accounts',
  }
  return MAP[t] ?? `Topic ${t}`
}

export function topicDataLabel(topic: number): string {
  const MAP: Record<number, string> = {
    1: 'KYC_PASSED',
    2: 'AML_PASSED',
    3: 'ACCREDITED_INVESTOR',
    10101000100000: 'INDIVIDUAL_INVESTOR',
    10101000100001: 'BASIC_IDENTITY',
    10101000100002: 'CONTACT_ADDRESS',
    10101000100003: 'SOVEREIGN_IDENTITY',
    10101000100004: 'POLITICALLY_EXPOSED',
    10101000200000: 'INSTITUTIONAL_INVESTOR',
    10101000200001: 'INSTITUTION_INFORMATION',
    10101000200002: 'INSTITUTION_DETAILS',
    10101000200008: 'LEGAL_IDENTIFICATION',
    10101000200009: 'INSTITUTIONAL_ROLE',
    10101000300002: 'COUNTRY',
    10101000300003: 'AML_STATUS',
    10101000300004: 'ETH_WALLETS',
    10101000300005: 'BANK_ACCOUNTS',
    10101000300006: 'CRYPTO_ACCOUNTS',
  }
  return MAP[topic] ?? 'CLAIM'
}