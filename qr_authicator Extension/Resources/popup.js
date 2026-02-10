import { generateTOTP, parseOtpAuthUrl, parseOtpAuthMigration } from './totp.js';

let accounts = [];
let updateInterval = null;

// Инициализация
document.addEventListener('DOMContentLoaded', async () => {
    await loadAccounts();
    renderAccounts();
    startAutoUpdate();
    setupEventListeners();
});

// Загрузка аккаунтов из storage
async function loadAccounts() {
    try {
        const result = await browser.storage.local.get('accounts');
        accounts = result.accounts || [];
    } catch (error) {
        console.error('Error loading accounts:', error);
        accounts = [];
    }
}

// Сохранение аккаунтов в storage
async function saveAccounts() {
    try {
        await browser.storage.local.set({ accounts });
    } catch (error) {
        console.error('Error saving accounts:', error);
    }
}

// Отрисовка списка аккаунтов
async function renderAccounts() {
    const accountsList = document.getElementById('accountsList');
    const emptyState = document.getElementById('emptyState');
    
    if (accounts.length === 0) {
        accountsList.innerHTML = '';
        emptyState.style.display = 'block';
        return;
    }
    
    emptyState.style.display = 'none';
    accountsList.innerHTML = '';
    
    for (const account of accounts) {
        const card = await createAccountCard(account);
        accountsList.appendChild(card);
    }
}

// Создание карточки аккаунта
async function createAccountCard(account) {
    const card = document.createElement('div');
    card.className = 'account-card';
    
    const { code, remaining } = await generateTOTP(account.secret);
    
    card.innerHTML = `
        <div class="account-header">
            <div class="account-name">${escapeHtml(account.name)}</div>
            <button class="btn-delete" data-id="${account.id}">Удалить</button>
        </div>
        <div class="code-display">
            <div class="code" data-code="${code}" title="Нажмите чтобы скопировать">${formatCode(code)}</div>
            <div class="timer">
                <svg class="timer-circle" width="40" height="40">
                    <circle cx="20" cy="20" r="18" fill="none" stroke="#e0e0e0" stroke-width="3"/>
                    <circle cx="20" cy="20" r="18" fill="none" stroke="#007aff" stroke-width="3"
                            stroke-dasharray="${2 * Math.PI * 18}"
                            stroke-dashoffset="${2 * Math.PI * 18 * (1 - remaining / 30)}"
                            stroke-linecap="round"/>
                </svg>
                <div class="timer-text">${remaining}</div>
            </div>
        </div>
    `;
    
    // Обработчик копирования кода
    const codeElement = card.querySelector('.code');
    codeElement.addEventListener('click', async () => {
        await copyToClipboard(code, codeElement);
    });
    
    // Обработчик удаления с подтверждением
    const deleteBtn = card.querySelector('.btn-delete');
    let deleteTimeout = null;
    
    deleteBtn.addEventListener('click', () => {
        if (deleteBtn.classList.contains('confirm')) {
            // Подтверждено - удаляем
            clearTimeout(deleteTimeout);
            deleteAccount(account.id);
        } else {
            // Первый клик - запрашиваем подтверждение
            deleteBtn.textContent = 'Точно?';
            deleteBtn.classList.add('confirm');
            
            // Через 3 секунды возвращаем обратно
            deleteTimeout = setTimeout(() => {
                deleteBtn.textContent = 'Удалить';
                deleteBtn.classList.remove('confirm');
            }, 3000);
        }
    });
    
    return card;
}

// Форматирование кода (разделение пробелом)
function formatCode(code) {
    if (code.length === 6) {
        return `${code.substring(0, 3)} ${code.substring(3)}`;
    }
    return code;
}

// Копирование в буфер обмена
async function copyToClipboard(code, element) {
    try {
        await navigator.clipboard.writeText(code);
        
        // Легкая подсветка
        element.style.backgroundColor = '#e3f2fd';
        element.style.borderRadius = '8px';
        element.style.padding = '4px 8px';
        element.style.margin = '-4px -8px';
        
        setTimeout(() => {
            element.style.backgroundColor = '';
            element.style.padding = '';
            element.style.margin = '';
        }, 300);
    } catch (error) {
        console.error('Error copying to clipboard:', error);
        
        // Fallback для старых браузеров
        const textArea = document.createElement('textarea');
        textArea.value = code;
        textArea.style.position = 'fixed';
        textArea.style.left = '-999999px';
        document.body.appendChild(textArea);
        textArea.select();
        
        try {
            document.execCommand('copy');
            element.style.backgroundColor = '#e3f2fd';
            element.style.borderRadius = '8px';
            
            setTimeout(() => {
                element.style.backgroundColor = '';
            }, 300);
        } catch (err) {
            console.error('Fallback copy failed:', err);
        }
        
        document.body.removeChild(textArea);
    }
}

// Экранирование HTML
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// Автообновление кодов
function startAutoUpdate() {
    if (updateInterval) {
        clearInterval(updateInterval);
    }
    
    updateInterval = setInterval(() => {
        updateTimers();
    }, 1000);
}

// Обновление только таймеров и кодов при необходимости
async function updateTimers() {
    const cards = document.querySelectorAll('.account-card');
    
    for (let i = 0; i < cards.length; i++) {
        const card = cards[i];
        const account = accounts[i];
        
        if (!account) continue;
        
        const { code, remaining } = await generateTOTP(account.secret);
        
        // Обновляем таймер
        const timerText = card.querySelector('.timer-text');
        const timerCircle = card.querySelector('.timer-circle circle:last-child');
        
        if (timerText) {
            timerText.textContent = remaining;
        }
        
        if (timerCircle) {
            const circumference = 2 * Math.PI * 18;
            timerCircle.setAttribute('stroke-dashoffset', circumference * (1 - remaining / 30));
            
            // Меняем цвет таймера на красный в последние 10 секунд
            if (remaining <= 10) {
                timerCircle.setAttribute('stroke', '#ff3b30');
            } else {
                timerCircle.setAttribute('stroke', '#007aff');
            }
        }
        
        // Обновляем код только если он изменился
        const codeElement = card.querySelector('.code');
        const currentCode = codeElement.dataset.code;
        
        // Меняем цвет кода на красный в последние 10 секунд
        if (remaining <= 10) {
            codeElement.style.color = '#ff3b30';
        } else {
            codeElement.style.color = '#007aff';
        }
        
        if (currentCode !== code) {
            codeElement.dataset.code = code;
            codeElement.textContent = formatCode(code);
        }
    }
}

// Удаление аккаунта
async function deleteAccount(id) {
    accounts = accounts.filter(acc => acc.id !== id);
    await saveAccounts();
    renderAccounts();
}

// Добавление аккаунта вручную
async function addManualAccount() {
    const name = document.getElementById('accountName').value.trim();
    const secret = document.getElementById('secretKey').value.trim().replace(/\s/g, '');
    
    if (!name || !secret) {
        alert('Заполните все поля');
        return;
    }
    
    // Проверяем валидность секретного ключа
    try {
        await generateTOTP(secret);
    } catch (error) {
        alert('Неверный секретный ключ');
        return;
    }
    
    const account = {
        id: Date.now().toString(),
        name,
        secret
    };
    
    accounts.push(account);
    await saveAccounts();
    renderAccounts();
    closeModal();
}

// Импорт аккаунтов
async function importAccounts() {
    const importData = document.getElementById('importData').value.trim();
    
    if (!importData) {
        alert('Вставьте URL для импорта');
        return;
    }
    
    let imported = 0;
    
    // Проверяем тип URL
    if (importData.startsWith('otpauth-migration://')) {
        // Google Authenticator экспорт
        const parsedAccounts = parseOtpAuthMigration(importData);
        
        for (const acc of parsedAccounts) {
            accounts.push({
                id: Date.now().toString() + Math.random(),
                name: acc.name,
                secret: acc.secret
            });
            imported++;
        }
    } else if (importData.startsWith('otpauth://')) {
        // Обычный otpauth URL
        const parsed = parseOtpAuthUrl(importData);
        
        if (parsed && parsed.secret) {
            accounts.push({
                id: Date.now().toString(),
                name: parsed.name,
                secret: parsed.secret
            });
            imported++;
        }
    } else {
        alert('Неверный формат URL. Используйте otpauth:// или otpauth-migration://');
        return;
    }
    
    if (imported > 0) {
        await saveAccounts();
        renderAccounts();
        closeModal();
        alert(`Импортировано аккаунтов: ${imported}`);
    } else {
        alert('Не удалось импортировать аккаунты');
    }
}

// Модальное окно
function openModal() {
    document.getElementById('addModal').classList.remove('hidden');
}

function closeModal() {
    document.getElementById('addModal').classList.add('hidden');
    document.getElementById('accountName').value = '';
    document.getElementById('secretKey').value = '';
    document.getElementById('importData').value = '';
}

// Переключение вкладок
function switchTab(tabName) {
    document.querySelectorAll('.tab').forEach(tab => {
        tab.classList.toggle('active', tab.dataset.tab === tabName);
    });
    
    document.getElementById('manualTab').classList.toggle('hidden', tabName !== 'manual');
    document.getElementById('importTab').classList.toggle('hidden', tabName !== 'import');
}

// Настройка обработчиков событий
function setupEventListeners() {
    document.getElementById('addBtn').addEventListener('click', openModal);
    document.getElementById('closeModal').addEventListener('click', closeModal);
    document.getElementById('saveManual').addEventListener('click', addManualAccount);
    document.getElementById('importBtn').addEventListener('click', importAccounts);
    
    document.querySelectorAll('.tab').forEach(tab => {
        tab.addEventListener('click', () => switchTab(tab.dataset.tab));
    });
    
    // Закрытие модального окна по клику вне его
    document.getElementById('addModal').addEventListener('click', (e) => {
        if (e.target.id === 'addModal') {
            closeModal();
        }
    });
}

// Очистка при закрытии
window.addEventListener('unload', () => {
    if (updateInterval) {
        clearInterval(updateInterval);
    }
});
