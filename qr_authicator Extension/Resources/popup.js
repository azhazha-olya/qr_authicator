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
    card.draggable = true;
    card.dataset.accountId = account.id;
    
    const { code, remaining } = await generateTOTP(account.secret);
    
    card.innerHTML = `
        <div class="account-header">
            <div class="account-name">${escapeHtml(account.name)}</div>
            <button class="btn-delete" data-id="${account.id}">удалить</button>
        </div>
        <div class="code-display">
            <div class="code" data-code="${code}">${formatCode(code)}</div>
            <div class="timer-container">
                <div class="timer-bar">
                    <div class="timer-progress"></div>
                </div>
                <div class="timer-text">${remaining}</div>
            </div>
        </div>
    `;
    
    // Обработчик копирования по клику на всю карточку
    let clickStartTime = 0;
    let isDragging = false;
    
    card.addEventListener('mousedown', () => {
        clickStartTime = Date.now();
        isDragging = false;
    });
    
    card.addEventListener('click', async (e) => {
        // Игнорируем клик если это кнопка удаления или было перетаскивание
        if (e.target.closest('.btn-delete') || isDragging) {
            return;
        }
        
        // Игнорируем если это было долгое нажатие (начало drag)
        const clickDuration = Date.now() - clickStartTime;
        if (clickDuration > 200) {
            return;
        }
        
        const currentCode = card.querySelector('.code').dataset.code;
        await copyToClipboard(currentCode, card);
    });
    
    // Drag and drop обработчики
    card.addEventListener('dragstart', (e) => {
        isDragging = true;
        card.classList.add('dragging');
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', account.id);
    });
    
    card.addEventListener('dragend', () => {
        card.classList.remove('dragging');
        setTimeout(() => {
            isDragging = false;
        }, 100);
    });
    
    card.addEventListener('dragover', (e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        
        const draggingCard = document.querySelector('.dragging');
        if (draggingCard && draggingCard !== card) {
            card.classList.add('drag-over');
        }
    });
    
    card.addEventListener('dragleave', () => {
        card.classList.remove('drag-over');
    });
    
    card.addEventListener('drop', async (e) => {
        e.preventDefault();
        card.classList.remove('drag-over');
        
        const draggedId = e.dataTransfer.getData('text/plain');
        const targetId = account.id;
        
        if (draggedId !== targetId) {
            await reorderAccounts(draggedId, targetId);
        }
    });
    
    // Обработчик удаления с подтверждением
    const deleteBtn = card.querySelector('.btn-delete');
    let deleteTimeout = null;
    
    deleteBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        
        if (deleteBtn.classList.contains('confirm')) {
            clearTimeout(deleteTimeout);
            deleteAccount(account.id);
        } else {
            deleteBtn.textContent = 'точно?';
            deleteBtn.classList.add('confirm');
            
            deleteTimeout = setTimeout(() => {
                deleteBtn.textContent = 'удалить';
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
async function copyToClipboard(code, card) {
    try {
        await navigator.clipboard.writeText(code);
        
        // Легкая анимация масштаба
        card.style.transform = 'scale(0.97)';
        
        setTimeout(() => {
            card.style.transform = '';
        }, 150);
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
            card.style.transform = 'scale(0.97)';
            setTimeout(() => {
                card.style.transform = '';
            }, 150);
        } catch (err) {
            console.error('Fallback copy failed:', err);
        }
        
        document.body.removeChild(textArea);
    }
}

// Перестановка аккаунтов
async function reorderAccounts(draggedId, targetId) {
    const draggedIndex = accounts.findIndex(acc => acc.id === draggedId);
    const targetIndex = accounts.findIndex(acc => acc.id === targetId);
    
    if (draggedIndex === -1 || targetIndex === -1) return;
    
    // Удаляем перетаскиваемый элемент
    const [draggedAccount] = accounts.splice(draggedIndex, 1);
    
    // Вставляем на новое место
    accounts.splice(targetIndex, 0, draggedAccount);
    
    await saveAccounts();
    renderAccounts();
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
        const timerProgress = card.querySelector('.timer-progress');
        
        if (timerText) {
            timerText.textContent = remaining;
        }
        
        if (timerProgress) {
            const percentage = (remaining / 30) * 100;
            timerProgress.style.width = `${percentage}%`;
            
            // Меняем цвет в последние 10 секунд
            if (remaining <= 10) {
                timerProgress.style.background = '#ff3b30';
            } else {
                timerProgress.style.background = '#007aff';
            }
        }
        
        // Обновляем код только если он изменился
        const codeElement = card.querySelector('.code');
        const currentCode = codeElement.dataset.code;
        
        // Меняем цвет кода в последние 10 секунд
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
    
    // Закрытие модального окна по клику на overlay
    document.querySelector('.modal-overlay')?.addEventListener('click', closeModal);
}

// Очистка при закрытии
window.addEventListener('unload', () => {
    if (updateInterval) {
        clearInterval(updateInterval);
    }
});
