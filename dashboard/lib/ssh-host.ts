export const SSH_HOST = "tunl.online";
export const SSH_PORT = 2222;
export const SSH_HOST_KEY_TYPE = "ED25519";
export const SSH_HOST_FINGERPRINT =
  process.env.NEXT_PUBLIC_SSH_HOST_FINGERPRINT ||
  "SHA256:t1UQYA1IZ+/kHD7kN0iqSdxEZS1FV8y1lBct5wbAXSQ";
