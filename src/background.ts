const APP_PAGE = 'app.html';

// manifest 里没有 default_popup，onClicked 才会触发
chrome.action.onClicked.addListener(() => {
  void chrome.tabs.create({ url: chrome.runtime.getURL(APP_PAGE) });
});

chrome.runtime.onInstalled.addListener(() => {
  chrome.action.setTitle({ title: '打开书签体检' });
});
