package com.wendao.ai.xiuxian;

import android.os.Bundle;
import android.webkit.ValueCallback;

import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(WendaoPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }

    /** 返回键先交给页面处理：关闭弹窗或回到正文，未被处理才退出应用。 */
    @Override
    public void onBackPressed() {
        if (getBridge() == null || getBridge().getWebView() == null) {
            exitApplication();
            return;
        }
        getBridge().getWebView().evaluateJavascript(
            "(function(){try{return window.__wendaoHandleBack ? window.__wendaoHandleBack() === true : false;}catch(e){return false;}})()",
            new ValueCallback<String>() {
                @Override
                public void onReceiveValue(String value) {
                    if (!"true".equals(value)) {
                        runOnUiThread(() -> exitApplication());
                    }
                }
            }
        );
    }

    private void exitApplication() {
        super.onBackPressed();
    }
}
