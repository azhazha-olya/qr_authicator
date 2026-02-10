// Background script для QR Authenticator

// Инициализация при установке расширения
browser.runtime.onInstalled.addListener(async (details) => {
    if (details.reason === 'install') {
        console.log('QR Authenticator installed');
        
        // Инициализируем пустой массив аккаунтов
        await browser.storage.local.set({ accounts: [] });
    }
});

// Обработка сообщений от других частей расширения
browser.runtime.onMessage.addListener((request, sender, sendResponse) => {
    console.log('Received request:', request);
    
    if (request.action === 'getAccounts') {
        browser.storage.local.get('accounts').then(result => {
            sendResponse({ accounts: result.accounts || [] });
        });
        return true; // Асинхронный ответ
    }
    
    if (request.action === 'saveAccounts') {
        browser.storage.local.set({ accounts: request.accounts }).then(() => {
            sendResponse({ success: true });
        });
        return true;
    }
});

