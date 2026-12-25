// PrinterGlobus: qog'ozni aylantiruvchi qo'l (Arduino + 2 ta servo)
// Kompyuter "FLIP\n" yuboradi -> qo'l ishlaydi -> "DONE\n" qaytaradi (9600 baud).
// Ulanish: SERVO_ARM -> D9 (qo'lni chiqarga/ichkariga suradi), SERVO_TURN -> D10 (qog'ozni aylantiradi).
// Servo ta'minoti ALOHIDA 5V (kamida 2A) bo'lsin, GND Arduino bilan umumiy.
// MUHIM: quyidagi burchaklarni qurilmangizga qarab sozlang; avval qog'ozsiz sinab ko'ring.
#include <Servo.h>

const int PIN_ARM = 9, PIN_TURN = 10;
const int ARM_HOME = 10, ARM_OUT = 120;     // qo'l: tayyor holat / chiqish tray'iga yetgan
const int TURN_HOME = 0, TURN_FLIP = 180;   // aylantirish: boshlang'ich / aylantirilgan
Servo arm, turn;

void move(Servo &s, int from, int to, int stepMs = 12) {
  int d = to > from ? 1 : -1;
  for (int a = from; a != to; a += d) { s.write(a); delay(stepMs); }
  s.write(to);
}

void flipPaper() {
  move(arm, ARM_HOME, ARM_OUT);        // 1. chiqqan varaqlarga boradi
  delay(400);
  move(turn, TURN_HOME, TURN_FLIP);    // 2. varaqlarni aylantiradi
  delay(400);
  move(arm, ARM_OUT, ARM_HOME);        // 3. kirish tray'iga qaytaradi
  delay(400);
  move(turn, TURN_FLIP, TURN_HOME);    // 4. boshlang'ich holatga
}

void setup() {
  Serial.begin(9600);
  arm.attach(PIN_ARM); turn.attach(PIN_TURN);
  arm.write(ARM_HOME); turn.write(TURN_HOME);
  Serial.println("READY");
}

void loop() {
  if (Serial.available()) {
    String cmd = Serial.readStringUntil('\n'); cmd.trim();
    if (cmd == "FLIP") { flipPaper(); Serial.println("DONE"); }
    else if (cmd == "PING") Serial.println("PONG");
  }
}
