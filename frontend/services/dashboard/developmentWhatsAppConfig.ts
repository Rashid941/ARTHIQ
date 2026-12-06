/** Development-only recipient for explicit synthetic dashboard test mode. */
export function getDevelopmentWhatsAppTestRecipient(isDevelopmentBuild: boolean = __DEV__): string | null {
  // The first authorized development number resolves to the device owner's self-chat.
  return isDevelopmentBuild ? "919987849699" : null;
}
