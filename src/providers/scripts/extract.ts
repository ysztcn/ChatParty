/**
 * 获取AI最后一条消息的脚本
 * @param providerId AI提供商ID
 * @returns 对应的JavaScript脚本字符串
 */

import type { ProviderId } from '../types'
import { getProviderScript, htmlToMarkdownHelper, visibilityHelper } from './shared'

export function getLastMessageScript(providerId: string): string {
  const scripts: Record<ProviderId, () => string> = {
    kimi: () => getKimiLastMessageScript(),
    grok: () => getGrokLastMessageScript(),
    deepseek: () => getDeepSeekLastMessageScript(),
    doubao: () => getDouBaoLastMessageScript(),
    qwen: () => getQwenLastMessageScript(),
    glm: () => getGLMLastMessageScript(),
    yuanbao: () => getYuanBaoLastMessageScript(),
    gemini: () => getGeminiLastMessageScript(),
    chatgpt: () => getChatGPTLastMessageScript(),
    mimo: () => getMimoLastMessageScript()
  }

  const scriptGenerator = getProviderScript(scripts, providerId)
  const defaultScript = scriptGenerator ? scriptGenerator() : ''
  return defaultScript
}

function getKimiLastMessageScript(): string {
  return `(() => {
    ${htmlToMarkdownHelper}
    ${visibilityHelper}
    const selectors = [
      '.segment-assistant .markdown-container',
      '.segment-assistant .segment-content-box [class*="markdown"]',
      '.segment-assistant .segment-content',
      '.segment-content-box',
      '.segment-content',
      '[class*="markdown"]'
    ];
    for (const sel of selectors) {
      const messages = document.querySelectorAll(sel);
      if (messages.length === 0) continue;
      const lastMessage = __getLastVisibleMessage(messages);
      if (!lastMessage) continue;
      const text = htmlToMarkdown(lastMessage).trim();
      if (text.length > 0) return text;
    }
    return '';
  })()`
}

function getGrokLastMessageScript(): string {
  return `(() => {
    ${htmlToMarkdownHelper}
    ${visibilityHelper}
    const selectors = [
      '[data-streamdown-chat-markdown]',
      '[data-markdown-row]',
      '.response-content-markdown',
      '[class*="markdown"]'
    ];
    for (const sel of selectors) {
      const messages = document.querySelectorAll(sel);
      if (messages.length === 0) continue;
      const lastMessage = __getLastVisibleMessage(messages);
      if (!lastMessage) continue;
      const text = htmlToMarkdown(lastMessage).trim();
      if (text.length > 0) return text;
    }
    return '';
  })()`
}

function getDeepSeekLastMessageScript(): string {
  return `(() => {
    ${htmlToMarkdownHelper}
    ${visibilityHelper}
    const selectors = [
      '.ds-markdown',
      '[class*="markdown"]'
    ];
    for (const sel of selectors) {
      const messages = document.querySelectorAll(sel);
      if (messages.length === 0) continue;
      const lastMessage = __getLastVisibleMessage(messages);
      if (!lastMessage) continue;
      const text = htmlToMarkdown(lastMessage).trim();
      if (text.length > 0) return text;
    }
    return '';
  })()`
}

function getDouBaoLastMessageScript(): string {
  return `(() => {
    ${htmlToMarkdownHelper}
    ${visibilityHelper}

    function getChatArea() {
      const mainEl = document.querySelector('main');
      if (mainEl) return mainEl;
      const chatArea = document.querySelector('[class*="chat-area"]')
        || document.querySelector('[class*="chat-main"]')
        || document.querySelector('[class*="conversation-main"]')
        || document.querySelector('[class*="dialogue"]')
        || document.querySelector('[id*="chat"]');
      if (chatArea) return chatArea;
      const allSections = document.querySelectorAll('section');
      for (const section of allSections) {
        if (section.querySelector('[data-testid="receive_message"]')) return section;
      }
      return document.body;
    }

    function stripRecommendQuestions(el) {
      const clone = el.cloneNode(true);
      const removeSelectors = [
        '[class*="recommend"]',
        '[class*="suggest"]',
        '[class*="related-question"]',
        '[class*="follow-up"]',
        '[class*="hot-question"]',
        '[class*="question-list"]',
        '[class*="question-card"]',
        '[class*="more-question"]',
        '[data-testid*="question"]',
        '[class*="expand-btn"]',
        '[class*="action-bar"]',
        '[class*="toolbar"]',
        '[class*="feedback"]',
        '[class*="copy-btn"]',
        '[class*="like-btn"]',
        '[class*="dislike"]'
      ];
      for (const sel of removeSelectors) {
        const nodes = clone.querySelectorAll(sel);
        nodes.forEach(n => n.remove());
      }
      return clone;
    }

    const chatArea = getChatArea();

    const selectors = [
      '[data-testid="receive_message"] [class*="markdown"]',
      '[data-testid="receive_message"] .message-content',
      '[data-testid="receive_message"]',
      '.chat-message-assistant [class*="markdown"]',
      '.chat-message-assistant',
      '[class*="assistant-message"] [class*="markdown"]',
      '[class*="bot-message"] [class*="markdown"]',
      '[class*="ai-message"] [class*="markdown"]',
      '[class*="message-bubble"] [class*="markdown"]',
      '.message-content-container [class*="markdown"]',
      '[class*="chat-content"] [class*="markdown"]',
      '[class*="response-content"] [class*="markdown"]',
      '[class*="answer-content"] [class*="markdown"]',
      '.markdown-body'
    ];

    const debugInfo = [];

    for (const sel of selectors) {
      try {
        const messages = chatArea.querySelectorAll(sel);
        debugInfo.push(sel + ' => ' + messages.length + ' matches');
        if (messages.length > 0) {
          const lastMessage = __getLastVisibleMessage(messages);
          if (lastMessage) {
            const text = htmlToMarkdown(lastMessage).trim();
            if (text.length > 0) {
              console.log('[Doubao] 使用选择器:', sel, '提取到', text.length, '字符');
              return text;
            }
          }
        }
      } catch(e) {
        debugInfo.push(sel + ' => error: ' + e.message);
      }
    }

    const receiveEls = chatArea.querySelectorAll('[data-testid="receive_message"]');
    debugInfo.push('[data-testid="receive_message"] total: ' + receiveEls.length);
    const lastReceive = __getLastVisibleMessage(receiveEls);
    if (lastReceive) {
      const cleaned = stripRecommendQuestions(lastReceive);
      const text = htmlToMarkdown(cleaned).trim();
      if (text.length > 0) {
        console.log('[Doubao] receive_message清洗后提取到', text.length, '字符');
        return text;
      }
    }

    const allDivs = chatArea.querySelectorAll('[class*="markdown"]');
    debugInfo.push('[class*="markdown"] total: ' + allDivs.length);
    const lastDiv = __getLastVisibleMessage(allDivs);
    if (lastDiv) {
      const text = htmlToMarkdown(lastDiv).trim();
      if (text.length > 0) {
        console.log('[Doubao] 兜底提取到', text.length, '字符');
        return text;
      }
    }

    const chatEls = chatArea.querySelectorAll('[class*="message"] [class*="content"]');
    debugInfo.push('message content elements: ' + chatEls.length);
    const lastChat = __getLastVisibleMessage(chatEls);
    if (lastChat) {
      const cleaned = stripRecommendQuestions(lastChat);
      const text = htmlToMarkdown(cleaned).trim();
      if (text.length > 0) {
        console.log('[Doubao] 文本兜底提取到', text.length, '字符');
        return text;
      }
    }

    console.warn('[Doubao] 所有选择器均未匹配:', debugInfo);
    return '';
  })()`
}

function getQwenLastMessageScript(): string {
  return `(() => {
    ${htmlToMarkdownHelper}
    ${visibilityHelper}
    const selectors = [
      '.qk-markdown',
      '.qk-markdown-react',
      '[class*="qk-markdown"]',
      '.markdown-body',
      '[class*="answer-content"]',
      '[class*="response-content"]',
      '[class*="chat-message-assistant"]',
      '.chat-msg-content'
    ];
    for (const sel of selectors) {
      const messages = document.querySelectorAll(sel);
      if (messages.length === 0) continue;
      const lastMessage = __getLastVisibleMessage(messages);
      if (!lastMessage) continue;
      const text = htmlToMarkdown(lastMessage).trim();
      if (text.length > 0) return text;
    }
    return '';
  })()`
}

function getGLMLastMessageScript(): string {
  return `(() => {
    ${htmlToMarkdownHelper}
    ${visibilityHelper}
    const selectors = [
      // 新版 chatglm.cn（AgentMore）每条 AI 回复正文在 .markdown-body 内；
      // 不能先用 [class*="markdown"]，否则会匹配到表格复制按钮/图标等空文本子元素
      '.assistant-message-item .markdown-body',
      '.markdown-body',
      // 旧版页面保留为兜底
      '.answer-content-wrap',
      '[class*="markdown"]'
    ];
    for (const sel of selectors) {
      const messages = document.querySelectorAll(sel);
      if (messages.length === 0) continue;
      const lastMessage = __getLastVisibleMessage(messages);
      if (!lastMessage) continue;
      const text = htmlToMarkdown(lastMessage).trim();
      if (text.length > 0) return text;
    }
    return '';
  })()`
}

function getYuanBaoLastMessageScript(): string {
  return `(() => {
    ${htmlToMarkdownHelper}
    ${visibilityHelper}
    const selectors = [
      '.agent-chat__list__item__content',
      '[class*="markdown"]'
    ];
    for (const sel of selectors) {
      const messages = document.querySelectorAll(sel);
      if (messages.length === 0) continue;
      const lastMessage = __getLastVisibleMessage(messages);
      if (!lastMessage) continue;
      const text = htmlToMarkdown(lastMessage).trim();
      if (text.length > 0) return text;
    }
    return '';
  })()`
}

function getGeminiLastMessageScript(): string {
  return `(() => {
    ${htmlToMarkdownHelper}
    ${visibilityHelper}
    const selectors = [
      'message-content',
      '[class*="model-response"]',
      '[class*="response-container"]',
      '.markdown-main-panel',
      '[class*="message-content"]',
      'model-response',
      '[class*="markdown"]'
    ];
    for (const sel of selectors) {
      const messages = document.querySelectorAll(sel);
      if (messages.length === 0) continue;
      const lastMessage = __getLastVisibleMessage(messages);
      if (!lastMessage) continue;
      const text = htmlToMarkdown(lastMessage).trim();
      if (text.length > 0) return text;
    }
    return '';
  })()`
}

function getChatGPTLastMessageScript(): string {
  return `(() => {
    ${htmlToMarkdownHelper}
    ${visibilityHelper}
    const selectors = [
      '[data-dil-response]',
      '[data-message-author-role="assistant"]',
      '[class*="markdown"]',
      '.agent-turn',
      '[class*="message-content"]',
      '[class*="response"]'
    ];
    for (const sel of selectors) {
      const messages = document.querySelectorAll(sel);
      if (messages.length === 0) continue;
      const lastMessage = __getLastVisibleMessage(messages);
      if (!lastMessage) continue;
      const text = htmlToMarkdown(lastMessage).trim();
      if (text.length > 0) return text;
    }
    return '';
  })()`
}

function getMimoLastMessageScript(): string {
  return `(() => {
    ${htmlToMarkdownHelper}
    ${visibilityHelper}
    const selectors = [
      '.markdown-prose',
      '[class*="markdown"]'
    ];
    for (const sel of selectors) {
      const messages = document.querySelectorAll(sel);
      if (messages.length === 0) continue;
      const lastMessage = __getLastVisibleMessage(messages);
      if (!lastMessage) continue;
      const text = htmlToMarkdown(lastMessage).trim();
      if (text.length > 0) return text;
    }
    return '';
  })()`
}
