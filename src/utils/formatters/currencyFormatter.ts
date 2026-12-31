// src/utils/formatters/currencyFormatter.ts

export interface CurrencyFormatOptions {
  currencySymbol?: string;
  currencyCode?: string;
  position?: 'before' | 'after';
  decimalPlaces?: number;
  thousandSeparator?: string;
  decimalSeparator?: string;
  showSymbol?: boolean;
}

/**
 * Format number to currency string based on settings
 * @param amount - Amount to format
 * @param options - Formatting options
 * @returns Formatted currency string
 * 
 * @example
 * formatCurrency(1000) // "1,000.00 ৳" (default: 2 decimal, symbol after)
 * formatCurrency(1000, { position: 'before' }) // "৳ 1,000"
 * formatCurrency(1000, { currencySymbol: '$', position: 'before' }) // "$ 1,000"
 */
export const formatCurrency = (
  amount: number | string,
  options: CurrencyFormatOptions = {}
): string => {
  const num = typeof amount === 'string' ? parseFloat(amount) : amount;
  
  if (isNaN(num)) return '0';
  
  const {
    currencySymbol = '৳',
    position = 'after',
    decimalPlaces = 2,
    thousandSeparator = ',',
    decimalSeparator = '.',
    showSymbol = true
  } = options;
  
  // Format with thousand separators (আন্তর্জাতিক grouping: 1,234,567)
  const places = Math.min(3, Math.max(0, Math.round(decimalPlaces)));
  let formattedNumber = num.toLocaleString('en-US', {
    minimumFractionDigits: places,
    maximumFractionDigits: places
  });
  if (thousandSeparator !== ',') {
    const [intPart, ...rest] = formattedNumber.split('.');
    formattedNumber = [intPart.replace(/,/g, thousandSeparator), ...rest].join('.');
  }
  if (decimalSeparator !== '.' && formattedNumber.includes('.')) {
    formattedNumber = formattedNumber.replace('.', decimalSeparator);
  }
  
  // Add currency symbol
  if (!showSymbol) {
    return formattedNumber;
  }
  
  if (position === 'before') {
    return `${currencySymbol}${formattedNumber}`;
  } else {
    return `${formattedNumber} ${currencySymbol}`;
  }
};

/**
 * Format currency using settings from SomitySettings
 * @param amount - Amount to format
 * @param financialSettings - Financial settings object
 * @returns Formatted currency string
 * 
 * @example
 * formatCurrencyWithSettings(1000, { currencySymbol: '৳', currencyPosition: 'before' })
 * // "৳ 1,000"
 */
export const formatCurrencyWithSettings = (
  amount: number | string,
  financialSettings?: {
    currencySymbol?: string;
    currencyPosition?: 'before' | 'after';
    decimalPlaces?: number;
    thousandSeparator?: string;
    decimalSeparator?: string;
  }
): string => {
  if (!financialSettings) {
    return formatCurrency(amount);
  }
  
  return formatCurrency(amount, {
    currencySymbol: financialSettings.currencySymbol || '৳',
    position: financialSettings.currencyPosition || 'after',
    decimalPlaces: financialSettings.decimalPlaces ?? 2,
    thousandSeparator: financialSettings.thousandSeparator ?? ',',
    decimalSeparator: financialSettings.decimalSeparator ?? '.'
  });
};

/**
 * Parse currency string back to number
 * @param currencyString - Currency string (e.g., "৳ 1,000" or "1,000 ৳")
 * @returns Number value
 */
export const parseCurrency = (currencyString: string): number => {
  if (!currencyString) return 0;
  
  // Remove currency symbols and spaces, keep numbers and decimal
  const numberString = currencyString.replace(/[^\d.-]/g, '');
  const num = parseFloat(numberString);
  
  return isNaN(num) ? 0 : num;
};

/**
 * Format amount for input field (no currency symbol)
 * @param amount - Amount to format
 * @returns Number string without any formatting
 */
export const formatAmountForInput = (amount: number | string): string => {
  const num = typeof amount === 'string' ? parseFloat(amount) : amount;
  if (isNaN(num)) return '0';
  return num.toString();
};

/**
 * Get currency symbol from currency code
 * @param currencyCode - Currency code (BDT, USD, EUR, GBP, INR)
 * @returns Currency symbol
 */
export const getCurrencySymbolFromCode = (currencyCode: string): string => {
  const symbols: Record<string, string> = {
    BDT: '৳',
    USD: '$',
    EUR: '€',
    GBP: '£',
    INR: '₹',
    CAD: 'C$',
    AUD: 'A$',
    JPY: '¥',
    CNY: '¥',
    PKR: '₨',
    NPR: '₨',
    LKR: '₨',
    SGD: 'S$',
    MYR: 'RM'
  };
  
  return symbols[currencyCode] || currencyCode;
};