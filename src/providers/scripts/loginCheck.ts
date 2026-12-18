/**
 * 登录状态检查脚本工具类
 * 提供不同AI网站的登录状态检查脚本
 *
 * @author 月上中天
 * @since 2024-12-19 14:30
 * @version 1.0
 */

/**
 * 获取登录状态检查脚本
 * @param providerId AI提供商ID
 * @returns 对应的JavaScript脚本字符串
 */

import type { ProviderId } from '../types'
import { getProviderScript } from './shared'

export function getLoginCheckScript(providerId: string): string {
  const scripts: Record<ProviderId, string> = {
    kimi: `
      // 检查是否存在用户头像或登录相关元素
      !!(document.querySelector("[class='user-name']") && 
      document.querySelector("[class='user-name']").innerText != '登录')
    `,
    grok: `
      // 检查grok的登录状态: 未登录时页面存在 Sign in / Sign up 入口
      !(document.querySelector('a[href^="/sign-in"]') || document.querySelector('a[href^="/sign-up"]'))
    `,
    deepseek: `
      // 检查DeepSeek的登录状态: 未登录时存在 Log in / Sign up 登录入口
      !Array.from(document.querySelectorAll('button, a')).some(el => {
        const t = (el.textContent || '').trim();
        return t === 'Log in' || t === 'Log In' || t === 'Sign up' || t === '登录' || t === '注册';
      })
    `,
    doubao: `
      // 检查豆包的登录状态: 新版页面用 data-testid="to_login_button"，旧版用 .semi-button-content
      (function () {
        var btn = document.querySelector('[data-testid="to_login_button"]');
        if (btn) {
          var rect = btn.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0 && getComputedStyle(btn).visibility !== 'hidden') return false;
        }
        return !Array.from(document.querySelectorAll('.semi-button-content'))
          .some(el => el.textContent && el.textContent.includes('登录'));
      })()
    `,
    qwen: `
      // 检查通义千问的登录状态
      !Array.from(document.querySelectorAll('button'))
        .some(btn => {
          const text = (btn.textContent || '').trim();
          return text === '登录' || text === '立即登录';
        })
    `,
    glm: `
      // 检查GLM的登录状态: 登录按钮/手机号表单可见即未登录；否则读 vuex 用户信息，最后回退 cookie
      (function () {
        var loginBtn = document.querySelector('.general-home__login-button');
        if (loginBtn) {
          var btnRect = loginBtn.getBoundingClientRect();
          if (btnRect.width > 0 && btnRect.height > 0 && getComputedStyle(loginBtn).visibility !== 'hidden') return false;
        }
        var formInput = document.querySelector('input[placeholder*="手机号"], input[placeholder*="验证码"]');
        if (formInput) {
          var rect = formInput.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0 && formInput.getClientRects().length > 0) return false;
        }
        try {
          var raw = localStorage.getItem("vuex");
          var userInfo = raw ? ((JSON.parse(raw).Home || {}).userInfo || null) : null;
          if (userInfo) return !!(userInfo.phone || userInfo.username) && !userInfo.is_guest;
        } catch (e) {}
        return /(?:^|;\\s*)chatglm_token=([^;]+)/.test(document.cookie);
      })()
    `,
    yuanbao: `
      // 检查yuanbao的登录状态
      !(document.querySelector('.agent-dialogue__tool__login') && 
      (document.querySelector('.agent-dialogue__tool__login').textContent === '登录'))
    `,
    gemini: `
      !!document.querySelector('.gb_be')
    `,
    chatgpt: `
      !!document.querySelector('[alt="Profile image"]')
    `,
    mimo: `
      // 新版 mimo.mi.com 未登录时渲染「立即登录」，登录后该按钮不再存在
      !Array.from(document.querySelectorAll('button, [role="button"]'))
        .some(function (el) { return (el.textContent || '').trim() === '立即登录'; })
    `
  }

  const scriptGenerator = getProviderScript(scripts, providerId)
  const defaultScript = scriptGenerator || 'false'

  return defaultScript
}
