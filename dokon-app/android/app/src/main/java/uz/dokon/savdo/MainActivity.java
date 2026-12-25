package uz.dokon.savdo;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(DokonPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
