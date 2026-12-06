import com.google.zxing.BarcodeFormat;
import com.google.zxing.BinaryBitmap;
import com.google.zxing.DecodeHintType;
import com.google.zxing.MultiFormatReader;
import com.google.zxing.MultiFormatWriter;
import com.google.zxing.NotFoundException;
import com.google.zxing.PlanarYUVLuminanceSource;
import com.google.zxing.common.HybridBinarizer;
import com.google.zxing.oned.UPCEReader;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Random;

final class Compare {
    private record Symbol(BarcodeFormat format, String digits, String gtin) {}
    private record Frame(String name, String expected, int width, int height, byte[] pixels) {}

    private static final int WIDTH = 640;
    private static final int HEIGHT = 480;
    private static final List<BarcodeFormat> FORMATS = List.of(
        BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E);
    private static final MultiFormatReader READER = new MultiFormatReader();

    public static void main(String[] args) throws Exception {
        var directory = Path.of(args[1]);
        if (args[0].equals("generate")) generate(directory);
        else if (args[0].equals("read")) read(directory, args.length > 2 && args[2].equals("try-harder"));
        else throw new IllegalArgumentException("Use generate or read");
    }

    private static void generate(Path directory) throws Exception {
        Files.createDirectories(directory);
        var symbols = List.of(
            new Symbol(BarcodeFormat.EAN_13, "9521101530001", "09521101530001"),
            new Symbol(BarcodeFormat.EAN_13, "5000169656648", "05000169656648"),
            new Symbol(BarcodeFormat.EAN_13, "5063250556463", "05063250556463"),
            new Symbol(BarcodeFormat.EAN_8, "95200002", "00000095200002"),
            new Symbol(BarcodeFormat.EAN_8, "42602019", "00000042602019"),
            new Symbol(BarcodeFormat.UPC_A, "012345000058", "00012345000058"),
            new Symbol(BarcodeFormat.UPC_A, "042100005264", "00042100005264"),
            new Symbol(BarcodeFormat.UPC_E, "01234558", "00012345000058"),
            new Symbol(BarcodeFormat.UPC_E, "04252614", "00042100005264"),
            new Symbol(BarcodeFormat.UPC_E, "11234555", "00112345000055"));
        var manifest = new ArrayList<String>();
        var random = new Random(6201226);
        var writer = new MultiFormatWriter();
        for (int index = 0; index < symbols.size(); index++) {
            var symbol = symbols.get(index);
            var bars = writer.encode(symbol.digits(), symbol.format(), 0, 1);
            for (String profile : List.of("clean", "vertical", "tilt", "shade", "blur", "curved", "off-centre", "glare")) {
                var pixels = new byte[WIDTH * HEIGHT];
                for (int y = 0; y < HEIGHT; y++) {
                    for (int x = 0; x < WIDTH; x++) {
                        double u = x - WIDTH / 2.0;
                        double v = y - HEIGHT / 2.0;
                        double along = profile.equals("vertical") ? v : u;
                        double across = profile.equals("vertical") ? u : v;
                        if (profile.equals("tilt")) {
                            along = 0.94 * u - 0.342 * v;
                            across = 0.342 * u + 0.94 * v;
                        }
                        if (profile.equals("off-centre")) across -= 130;
                        if (profile.equals("curved")) along += 0.0012 * along * Math.abs(along);
                        double position = along / 3.3 + bars.getWidth() / 2.0;
                        int hits = 0;
                        int samples = profile.equals("blur") ? 5 : 1;
                        for (int sample = 0; sample < samples; sample++) {
                            int module = (int)Math.floor(position + (sample - samples / 2) * 0.23);
                            if (module >= 0 && module < bars.getWidth() && Math.abs(across) < 60 && bars.get(module, 0)) hits++;
                        }
                        int value = 228 - 191 * hits / samples;
                        if (profile.equals("shade")) value = Math.max(0, Math.min(255, value * 2 / 3 + x / 7 - 38));
                        if (profile.equals("glare")) value = Math.min(255, value + (int)(95 * Math.exp(-u * u / 2800)));
                        pixels[y * WIDTH + x] = (byte)value;
                    }
                }
                save(directory, manifest, new Frame(index + "-" + profile, symbol.gtin(), WIDTH, HEIGHT, pixels));
            }
        }
        for (int index = 0; index < 20; index++) {
            var pixels = new byte[WIDTH * HEIGHT];
            if (index < 7) Arrays.fill(pixels, (byte)(index * 32));
            else if (index < 14) random.nextBytes(pixels);
            else {
                int[] columns = random.ints(WIDTH, 0, 2).map(bit -> 35 + 175 * bit).toArray();
                for (int y = 0; y < HEIGHT; y++)
                    for (int x = 0; x < WIDTH; x++) pixels[y * WIDTH + x] = (byte)columns[x];
            }
            save(directory, manifest, new Frame(index + "-negative", "-", WIDTH, HEIGHT, pixels));
        }
        Files.write(directory.resolve("frames.tsv"), manifest);
    }

    private static void save(Path directory, List<String> manifest, Frame frame) throws Exception {
        Files.write(directory.resolve(frame.name() + ".gray"), frame.pixels());
        manifest.add(String.join("\t", frame.name(), frame.expected(),
            Integer.toString(frame.width()), Integer.toString(frame.height())));
    }

    private static void read(Path directory, boolean tryHarder) throws Exception {
        var frames = new ArrayList<Frame>();
        for (String line : Files.readAllLines(directory.resolve("frames.tsv"))) {
            String[] fields = line.split("\t");
            frames.add(new Frame(fields[0], fields[1], Integer.parseInt(fields[2]), Integer.parseInt(fields[3]),
                Files.readAllBytes(directory.resolve(fields[0] + ".gray"))));
        }
        READER.setHints(tryHarder
            ? Map.of(DecodeHintType.POSSIBLE_FORMATS, FORMATS, DecodeHintType.TRY_HARDER, true)
            : Map.of(DecodeHintType.POSSIBLE_FORMATS, FORMATS));
        for (int pass = 0; pass < 4; pass++) {
            for (Frame frame : frames) decode(frame);
        }
        for (Frame frame : frames) {
            long[] runtimes = new long[31];
            String reading = "-";
            for (int index = 0; index < runtimes.length; index++) {
                long start = System.nanoTime();
                reading = decode(frame);
                runtimes[index] = System.nanoTime() - start;
            }
            Arrays.sort(runtimes);
            System.out.printf(java.util.Locale.ROOT, "%s\t%s\t%.3f%n", frame.name(), reading, runtimes[15] / 1000.0);
        }
    }

    private static String decode(Frame frame) {
        var source = new PlanarYUVLuminanceSource(frame.pixels(), frame.width(), frame.height(),
            0, 0, frame.width(), frame.height(), false);
        try {
            var result = READER.decodeWithState(new BinaryBitmap(new HybridBinarizer(source)));
            var digits = result.getBarcodeFormat() == BarcodeFormat.UPC_E
                ? UPCEReader.convertUPCEtoUPCA(result.getText()) : result.getText();
            return "0".repeat(14 - digits.length()) + digits;
        } catch (NotFoundException exception) {
            return "-";
        } finally {
            READER.reset();
        }
    }
}
