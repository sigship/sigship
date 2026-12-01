resource "tls_cert_request" "api" {
  private_key_pem = <<EOF
-----BEGIN <<SPLIT>>RSA PRIVATE KEY-----
MIIEvQIBADANBgkqhkiG9w0BAQEFAASCFAKEKEYYHXhdLSTdxyaI4ybuM6APRlYS
UgYDYIcD9iPbDzfSY8rgzqHf7BqBzbNwJz7PnXanExZj1al8UupTpfc6cZMfcSe1
pSmMaTvT7QiwCLfxtcm7+0n3lRLa5TQzzP9b+WE6C+TyNWVH5qo1UKiVAIk2kaG+
kWXICMKfst4AH0ZKGvGRyy7I27yAqqnFoRwOV6wxgKAewfhRkZpvFl+E6P/1seGf
YiUF9RZOlXbX1maKuojgs0be1piiObcN1TdEur87ucvpObPdCMUlS6SdywPp5M+x
giULGtxL1/pxxsZMPlzKF33FQteDwBzoV/wDCbb46K4dYjZCbyzYhtbcrwF3vdyQ
-----END RSA PRIVATE KEY-----
EOF
}
