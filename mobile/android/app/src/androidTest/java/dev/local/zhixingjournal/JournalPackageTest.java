package dev.local.zhixingjournal;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import android.content.Context;
import android.content.pm.ApplicationInfo;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.io.InputStream;
import org.junit.Test;
import org.junit.runner.RunWith;

/** 在模拟器或真机验证安装包包含知行的离线入口，并使用本应用的标识。 */
@RunWith(AndroidJUnit4.class)
public class JournalPackageTest {
    @Test
    public void appIncludesOfflinePage() throws Exception {
        Context app = InstrumentationRegistry.getInstrumentation().getTargetContext();
        assertEquals(app.getString(R.string.package_name), app.getPackageName());
        assertEquals(0, app.getApplicationInfo().flags & ApplicationInfo.FLAG_ALLOW_BACKUP);
        try (InputStream page = app.getAssets().open("public/index.html")) {
            assertTrue(page.read() != -1);
        }
    }
}
