/**
 * 各 AI 站点注入脚本共用的运行时辅助代码
 */

import { isProviderId, type ProviderId } from '../types'

/**
 * 按已注册的 ProviderId 读取脚本映射
 */
export const getProviderScript = <T>(
  scripts: Record<ProviderId, T>,
  providerId: string
): T | undefined => (isProviderId(providerId) ? scripts[providerId] : undefined)

/**
 * HTML转Markdown的辅助脚本（注入到WebView中执行）
 */
export const htmlToMarkdownHelper = `
  function htmlToMarkdown(el) {
    if (!el) return '';
    function processNode(node) {
      if (node.nodeType === 3) return node.textContent;
      if (node.nodeType !== 1) return '';
      const tag = node.tagName.toLowerCase();
      const children = Array.from(node.childNodes).map(processNode).join('');
      switch (tag) {
        case 'h1': return '# ' + children + '\\n\\n';
        case 'h2': return '## ' + children + '\\n\\n';
        case 'h3': return '### ' + children + '\\n\\n';
        case 'h4': return '#### ' + children + '\\n\\n';
        case 'h5': return '##### ' + children + '\\n\\n';
        case 'h6': return '###### ' + children + '\\n\\n';
        case 'p': return children + '\\n\\n';
        case 'br': return '\\n';
        case 'strong': case 'b': return '**' + children + '**';
        case 'em': case 'i': return '*' + children + '*';
        case 'code':
          return (node.parentElement && node.parentElement.tagName.toLowerCase() === 'pre')
            ? children
            : '\`' + children + '\`';
        case 'pre': return '\\n\`\`\`\\n' + children + '\\n\`\`\`\\n\\n';
        case 'blockquote': return '> ' + children.replace(/\\n/g, '\\n> ') + '\\n\\n';
        case 'ul': return children;
        case 'ol': return children;
        case 'li': {
          const parent = node.parentElement;
          const idx = parent ? Array.from(parent.children).indexOf(node) + 1 : 1;
          const prefix = parent && parent.tagName.toLowerCase() === 'ol' ? idx + '. ' : '- ';
          return prefix + children.replace(/^\\n+|\\n+$/g, '') + '\\n';
        }
        case 'a': return '[' + children + '](' + (node.getAttribute('href') || '') + ')';
        case 'img': return '![' + (node.getAttribute('alt') || '') + '](' + (node.getAttribute('src') || '') + ')';
        case 'hr': return '\\n---\\n\\n';
        case 'table': return children + '\\n';
        case 'thead': return children;
        case 'tbody': return children;
        case 'tr': {
          const cells = Array.from(node.children).map(processNode).join('|');
          return '|' + cells + '|\\n';
        }
        case 'th': case 'td': return children;
        case 'span': return children;
        case 'div': return children + '\\n';
        case 'svg': return '';
        default: return children;
      }
    }
    let md = processNode(el);
    // 清理多余空行
    md = md.replace(/\\n{3,}/g, '\\n\\n').trim();
    return md;
  }
`

export const visibilityHelper = `
  function __isVisible(el) {
    if (!el) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
    return true;
  }
  function __isInViewport(el) {
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return false;
    return rect.top < window.innerHeight && rect.bottom > 0;
  }
  function __getLastVisibleMessage(messages) {
    const arr = Array.from(messages);
    if (arr.length === 0) return null;
    const visible = arr.filter(el => __isVisible(el));
    if (visible.length > 0) {
      const inViewport = visible.filter(el => __isInViewport(el));
      if (inViewport.length > 0) return inViewport[inViewport.length - 1];
      return visible[visible.length - 1];
    }
    return arr[arr.length - 1];
  }
`

/**
 * 写入 textarea/input/contenteditable 并触发框架可感知的输入事件
 */
export const inputValueHelper = `
  function __setInputValue(element, text) {
    element.focus();
    const tag = element.tagName;
    if (tag === 'TEXTAREA' || tag === 'INPUT') {
      const proto = tag === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
      if (setter) {
        setter.call(element, text);
      } else {
        element.value = text;
      }
      element.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    }

    // contenteditable：优先走 execCommand，其次 paste 事件，最后兜底赋 textContent 并补派发事件
    element.textContent = '';
    const selection = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(element);
    selection.removeAllRanges();
    selection.addRange(range);

    let inserted = false;
    try {
      inserted = document.execCommand('insertText', false, text);
    } catch (e) {
      inserted = false;
    }
    if (!inserted) {
      try {
        const dt = new DataTransfer();
        dt.setData('text/plain', text);
        const pasteEvent = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
        inserted = !element.dispatchEvent(pasteEvent);
      } catch (e) {
        inserted = false;
      }
    }
    if (!inserted) {
      element.textContent = text;
      try {
        element.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'insertText', data: text }));
      } catch (e) {}
      try {
        element.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
      } catch (e) {
        element.dispatchEvent(new Event('input', { bubbles: true }));
      }
    }
    return true;
  }
`

/**
 * 派发 Enter 键事件
 */
export const enterKeyHelper = `
  function __dispatchEnterKey(element) {
    const enterEvent = new KeyboardEvent('keydown', {
      bubbles: true,
      cancelable: true,
      key: 'Enter',
      code: 'Enter',
      keyCode: 13,
      which: 13,
    });
    return element.dispatchEvent(enterEvent);
  }
`
