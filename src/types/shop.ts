export interface SessionUser {
  sub: string
  email: string
  name: string
  picture?: string
}

export interface BankInfo {
  bankId: string
  accountNo: string
  accountName: string
}

export interface ConfigStatus {
  googleOAuthConfigured: boolean
  geminiConfigured: boolean
  groqConfigured: boolean
  aiConfigured: boolean
  aiProvider: 'gemini' | 'groq' | null
  brevoConfigured: boolean
  shopNotifyConfigured: boolean
  bankInfo: BankInfo
}

export interface AiRecommendation {
  source: 'gemini-3.8-flash' | 'openai/gpt-oss-120b' | 'fallback'
  title: string
  explanation: string
  recommendedPresetId: string
  customRecipe: {
    holder: string
    ribbon: string
    picks: string[]
  }
}

export interface OrderResult {
  orderCode: string
  totalVnd: number
  deliveryDate: string
  deliverySlot: string
  customerEmail: string
  qrUrl: string
  bankInfo: BankInfo
  emailSent: boolean
  emailNotice: string
  previewHtml: string
}

export interface AdvisorCriteria {
  occasion: string
  flowerType: string
  color: string
  budget: string
  note: string
}
