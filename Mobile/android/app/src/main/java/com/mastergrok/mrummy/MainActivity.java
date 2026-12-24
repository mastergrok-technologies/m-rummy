package com.mastergrok.mrummy;

import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
import androidx.activity.EdgeToEdge;
import androidx.activity.SystemBarStyle;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    private static final int NIGHT = 0xFF151A3B; // --night-bg on the website

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // Navy strips with white icons behind the clock and the home bar, on light and dark screens alike.
        // The page sits between them and above the keyboard (SystemBars.insetsHandling is off in capacitor.config.json).
        SystemBarStyle bars = SystemBarStyle.dark(Color.TRANSPARENT);
        EdgeToEdge.enable(this, bars, bars);
        View content = findViewById(android.R.id.content);
        content.setBackgroundColor(NIGHT);
        ViewCompat.setOnApplyWindowInsetsListener(content, (view, insets) -> {
            Insets edges = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout() | WindowInsetsCompat.Type.ime()
            );
            view.setPadding(edges.left, edges.top, edges.right, edges.bottom);
            return WindowInsetsCompat.CONSUMED;
        });
    }
}
