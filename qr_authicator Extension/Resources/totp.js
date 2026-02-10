// TOTP (Time-based One-Time Password) implementation

// Base32 декодирование
function base32Decode(base32) {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    base32 = base32.toUpperCase().replace(/=+$/, '');
    
    let bits = '';
    for (let i = 0; i < base32.length; i++) {
        const val = alphabet.indexOf(base32[i]);
        if (val === -1) throw new Error('Invalid base32 character');
        bits += val.toString(2).padStart(5, '0');
    }
    
    const bytes = new Uint8Array(Math.floor(bits.length / 8));
    for (let i = 0; i < bytes.length; i++) {
        bytes[i] = parseInt(bits.substr(i * 8, 8), 2);
    }
    
    return bytes;
}

// HMAC-SHA1
async function hmacSha1(key, message) {
    const cryptoKey = await crypto.subtle.importKey(
        'raw',
        key,
        { name: 'HMAC', hash: 'SHA-1' },
        false,
        ['sign']
    );
    
    const signature = await crypto.subtle.sign('HMAC', cryptoKey, message);
    return new Uint8Array(signature);
}

// Генерация TOTP кода
export async function generateTOTP(secret, timeStep = 30, digits = 6) {
    try {
        // Декодируем секретный ключ из base32
        const key = base32Decode(secret.replace(/\s/g, ''));
        
        // Получаем текущее время в секундах
        const epoch = Math.floor(Date.now() / 1000);
        const time = Math.floor(epoch / timeStep);
        
        // Конвертируем время в 8-байтовый массив
        const timeBuffer = new ArrayBuffer(8);
        const timeView = new DataView(timeBuffer);
        timeView.setUint32(4, time, false);
        
        // Вычисляем HMAC
        const hmac = await hmacSha1(key, new Uint8Array(timeBuffer));
        
        // Динамическое усечение
        const offset = hmac[hmac.length - 1] & 0x0f;
        const code = (
            ((hmac[offset] & 0x7f) << 24) |
            ((hmac[offset + 1] & 0xff) << 16) |
            ((hmac[offset + 2] & 0xff) << 8) |
            (hmac[offset + 3] & 0xff)
        );
        
        // Получаем последние digits цифр
        const otp = (code % Math.pow(10, digits)).toString().padStart(digits, '0');
        
        // Вычисляем оставшееся время
        const remaining = timeStep - (epoch % timeStep);
        
        return { code: otp, remaining };
    } catch (error) {
        console.error('Error generating TOTP:', error);
        return { code: '------', remaining: 0 };
    }
}

// Парсинг otpauth:// URL
export function parseOtpAuthUrl(url) {
    try {
        const urlObj = new URL(url);
        
        if (urlObj.protocol !== 'otpauth:') {
            throw new Error('Invalid protocol');
        }
        
        const type = urlObj.hostname; // totp или hotp
        const label = decodeURIComponent(urlObj.pathname.substring(1));
        const params = new URLSearchParams(urlObj.search);
        
        const secret = params.get('secret');
        const issuer = params.get('issuer') || label.split(':')[0] || 'Unknown';
        const accountName = label.includes(':') ? label.split(':')[1] : label;
        
        return {
            type,
            secret,
            issuer,
            accountName,
            name: `${issuer} (${accountName})`
        };
    } catch (error) {
        console.error('Error parsing otpauth URL:', error);
        return null;
    }
}

// Декодирование protobuf для otpauth-migration://
function decodeProtobuf(data) {
    const accounts = [];
    let offset = 0;
    
    while (offset < data.length) {
        const fieldNumber = data[offset] >> 3;
        const wireType = data[offset] & 0x07;
        offset++;
        
        if (wireType === 2) { // Length-delimited
            let length = 0;
            let shift = 0;
            
            while (true) {
                const byte = data[offset++];
                length |= (byte & 0x7f) << shift;
                if ((byte & 0x80) === 0) break;
                shift += 7;
            }
            
            if (fieldNumber === 1) { // OtpParameters
                const accountData = data.slice(offset, offset + length);
                const account = parseOtpParameters(accountData);
                if (account) accounts.push(account);
            }
            
            offset += length;
        } else {
            break;
        }
    }
    
    return accounts;
}

function parseOtpParameters(data) {
    let secret = null;
    let name = '';
    let issuer = '';
    let offset = 0;
    
    while (offset < data.length) {
        const fieldNumber = data[offset] >> 3;
        const wireType = data[offset] & 0x07;
        offset++;
        
        if (wireType === 2) { // Length-delimited (string or bytes)
            let length = 0;
            let shift = 0;
            
            while (offset < data.length) {
                const byte = data[offset++];
                length |= (byte & 0x7f) << shift;
                if ((byte & 0x80) === 0) break;
                shift += 7;
            }
            
            const value = data.slice(offset, offset + length);
            
            if (fieldNumber === 1) { // secret
                secret = base32Encode(value);
            } else if (fieldNumber === 2) { // name
                name = new TextDecoder().decode(value);
            } else if (fieldNumber === 3) { // issuer
                issuer = new TextDecoder().decode(value);
            }
            
            offset += length;
        } else if (wireType === 0) { // Varint
            while (offset < data.length && (data[offset] & 0x80)) {
                offset++;
            }
            offset++;
        }
    }
    
    if (secret) {
        return {
            secret,
            name: name || issuer || 'Unknown',
            issuer: issuer || name.split(':')[0] || 'Unknown'
        };
    }
    
    return null;
}

function base32Encode(bytes) {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    let bits = '';
    
    for (let i = 0; i < bytes.length; i++) {
        bits += bytes[i].toString(2).padStart(8, '0');
    }
    
    let result = '';
    for (let i = 0; i < bits.length; i += 5) {
        const chunk = bits.substr(i, 5).padEnd(5, '0');
        result += alphabet[parseInt(chunk, 2)];
    }
    
    return result;
}

// Парсинг otpauth-migration:// URL
export function parseOtpAuthMigration(url) {
    try {
        const urlObj = new URL(url);
        
        if (urlObj.protocol !== 'otpauth-migration:') {
            throw new Error('Invalid protocol');
        }
        
        const params = new URLSearchParams(urlObj.search);
        const data = params.get('data');
        
        if (!data) {
            throw new Error('No data parameter');
        }
        
        // Декодируем base64
        const binaryString = atob(data);
        const bytes = new Uint8Array(binaryString.length);
        for (let i = 0; i < binaryString.length; i++) {
            bytes[i] = binaryString.charCodeAt(i);
        }
        
        // Парсим protobuf
        const accounts = decodeProtobuf(bytes);
        
        return accounts;
    } catch (error) {
        console.error('Error parsing otpauth-migration URL:', error);
        return [];
    }
}
