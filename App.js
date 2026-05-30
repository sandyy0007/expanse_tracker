import React, { useEffect, useMemo, useState } from "react";
import {
  Alert,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as ImagePicker from "expo-image-picker";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import Svg, { Circle, G } from "react-native-svg";

const STORAGE_KEY = "personal-expense-tracker:v1";

const categories = [
  { name: "Food", color: "#E35D3F" },
  { name: "Transport", color: "#1B8A8F" },
  { name: "Shopping", color: "#B75C9D" },
  { name: "Bills", color: "#D79A2B" },
  { name: "Health", color: "#547AA5" },
  { name: "Salary", color: "#2E8B57" },
  { name: "Other", color: "#74706B" }
];

const starterTransactions = [
  {
    id: "seed-1",
    title: "Monthly salary",
    amount: 62000,
    type: "income",
    category: "Salary",
    date: isoDate(new Date()),
    note: "Primary income"
  },
  {
    id: "seed-2",
    title: "Groceries",
    amount: 3400,
    type: "expense",
    category: "Food",
    date: isoDate(new Date()),
    note: "Weekly store run"
  },
  {
    id: "seed-3",
    title: "Metro card",
    amount: 1200,
    type: "expense",
    category: "Transport",
    date: isoDate(new Date()),
    note: "Recharge"
  },
  {
    id: "seed-4",
    title: "Electricity bill",
    amount: 2850,
    type: "expense",
    category: "Bills",
    date: isoDate(new Date()),
    note: "Auto reminder"
  }
];

function isoDate(date) {
  return date.toISOString().slice(0, 10);
}

function formatCurrency(value) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0
  }).format(Number(value || 0));
}

function monthKey(date) {
  return String(date || "").slice(0, 7);
}

function currentMonthLabel(key) {
  const [year, month] = key.split("-");
  return new Date(Number(year), Number(month) - 1, 1).toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric"
  });
}

function getCategory(name) {
  return categories.find((category) => category.name === name) || categories[categories.length - 1];
}

function parseReceiptText(text) {
  const amountMatch = text.match(/(?:total|amount|paid|rs\.?|inr)\s*[:\-]?\s*(\d+(?:\.\d{1,2})?)/i);
  const dateMatch = text.match(/(\d{4}-\d{2}-\d{2}|\d{2}[/-]\d{2}[/-]\d{4})/);
  const titleLine = text
    .split(/\n+/)
    .map((line) => line.trim())
    .find((line) => line.length > 2 && !/total|amount|paid|invoice|receipt/i.test(line));

  let parsedDate = isoDate(new Date());
  if (dateMatch) {
    const raw = dateMatch[1];
    if (raw.includes("-") && raw.indexOf("-") === 4) parsedDate = raw;
    else {
      const [day, month, year] = raw.split(/[/-]/);
      parsedDate = `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
    }
  }

  return {
    title: titleLine || "Scanned bill",
    amount: amountMatch ? amountMatch[1] : "",
    type: "expense",
    category: inferCategory(text),
    date: parsedDate,
    note: "Created from bill scan"
  };
}

function inferCategory(text) {
  const value = text.toLowerCase();
  if (/food|cafe|restaurant|grocery|mart|supermarket/.test(value)) return "Food";
  if (/fuel|taxi|metro|bus|train|uber|ola/.test(value)) return "Transport";
  if (/electric|water|internet|mobile|bill/.test(value)) return "Bills";
  if (/pharmacy|clinic|hospital|medicine/.test(value)) return "Health";
  if (/store|mall|fashion|shopping/.test(value)) return "Shopping";
  return "Other";
}

export default function App() {
  const [transactions, setTransactions] = useState(starterTransactions);
  const [activeTab, setActiveTab] = useState("Dashboard");
  const [selectedMonth, setSelectedMonth] = useState(monthKey(isoDate(new Date())));
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [scanImage, setScanImage] = useState(null);
  const [ocrText, setOcrText] = useState("Fresh Mart\nDate: 2026-05-30\nTotal: 420.50");

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY).then((stored) => {
      if (stored) setTransactions(JSON.parse(stored));
    });
  }, []);

  useEffect(() => {
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(transactions));
  }, [transactions]);

  const monthTransactions = useMemo(
    () => transactions.filter((item) => monthKey(item.date) === selectedMonth),
    [transactions, selectedMonth]
  );

  const summary = useMemo(() => {
    const income = monthTransactions
      .filter((item) => item.type === "income")
      .reduce((sum, item) => sum + Number(item.amount), 0);
    const expense = monthTransactions
      .filter((item) => item.type === "expense")
      .reduce((sum, item) => sum + Number(item.amount), 0);
    return { income, expense, balance: income - expense };
  }, [monthTransactions]);

  const expenseByCategory = useMemo(() => {
    return categories
      .map((category) => ({
        ...category,
        value: monthTransactions
          .filter((item) => item.type === "expense" && item.category === category.name)
          .reduce((sum, item) => sum + Number(item.amount), 0)
      }))
      .filter((item) => item.value > 0);
  }, [monthTransactions]);

  function saveTransaction(form) {
    const normalized = {
      ...form,
      amount: Number(form.amount || 0),
      title: form.title.trim() || form.category,
      date: form.date || isoDate(new Date())
    };
    if (!normalized.amount || normalized.amount < 0) {
      Alert.alert("Invalid amount", "Enter an amount greater than zero.");
      return;
    }
    if (editing?.id) {
      setTransactions((items) => items.map((item) => (item.id === editing.id ? { ...normalized, id: editing.id } : item)));
    } else {
      setTransactions((items) => [{ ...normalized, id: `${Date.now()}` }, ...items]);
    }
    setEditorOpen(false);
    setEditing(null);
  }

  function deleteTransaction(id) {
    Alert.alert("Delete transaction?", "This cannot be undone.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => setTransactions((items) => items.filter((item) => item.id !== id)) }
    ]);
  }

  function openEditor(transaction = null) {
    setEditing(
      transaction || {
        title: "",
        amount: "",
        type: "expense",
        category: "Food",
        date: isoDate(new Date()),
        note: ""
      }
    );
    setEditorOpen(true);
  }

  async function pickReceipt() {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert("Permission needed", "Allow photo access to scan a bill image.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.75
    });
    if (!result.canceled) {
      setScanImage(result.assets[0].uri);
      setOcrText("Cafe Bloom\nDate: 2026-05-30\nTotal: 690\nPaid by card");
    }
  }

  function createFromScan() {
    const parsed = parseReceiptText(ocrText);
    setEditing(parsed);
    setEditorOpen(true);
  }

  async function exportReport() {
    const rows = monthTransactions
      .map(
        (item) =>
          `<tr><td>${item.date}</td><td>${item.title}</td><td>${item.category}</td><td>${item.type}</td><td>${formatCurrency(item.amount)}</td></tr>`
      )
      .join("");
    const html = `
      <html>
        <body style="font-family: Arial; padding: 24px;">
          <h1>Expense Report - ${currentMonthLabel(selectedMonth)}</h1>
          <p>Income: ${formatCurrency(summary.income)} | Expense: ${formatCurrency(summary.expense)} | Balance: ${formatCurrency(summary.balance)}</p>
          <table style="width:100%; border-collapse: collapse;">
            <thead><tr><th>Date</th><th>Title</th><th>Category</th><th>Type</th><th>Amount</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </body>
      </html>`;
    const pdf = await Print.printToFileAsync({ html });
    if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(pdf.uri);
    else Alert.alert("Report ready", pdf.uri);
  }

  const tabs = ["Dashboard", "Transactions", "Scan", "Reports", "Settings"];

  return (
    <SafeAreaView style={styles.shell}>
      <StatusBar barStyle="dark-content" backgroundColor="#F7F5EF" />
      <View style={styles.header}>
        <View>
          <Text style={styles.eyebrow}>Personal finance</Text>
          <Text style={styles.title}>Expense Tracker</Text>
        </View>
        <Pressable style={styles.primaryIconButton} onPress={() => openEditor()}>
          <Text style={styles.primaryIconText}>+</Text>
        </Pressable>
      </View>

      <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>
        {activeTab === "Dashboard" && (
          <Dashboard
            selectedMonth={selectedMonth}
            setSelectedMonth={setSelectedMonth}
            summary={summary}
            expenses={expenseByCategory}
            transactions={monthTransactions}
          />
        )}
        {activeTab === "Transactions" && (
          <Transactions
            transactions={monthTransactions}
            onEdit={openEditor}
            onDelete={deleteTransaction}
            selectedMonth={selectedMonth}
            setSelectedMonth={setSelectedMonth}
          />
        )}
        {activeTab === "Scan" && (
          <Scan
            scanImage={scanImage}
            ocrText={ocrText}
            setOcrText={setOcrText}
            pickReceipt={pickReceipt}
            createFromScan={createFromScan}
          />
        )}
        {activeTab === "Reports" && (
          <Reports
            selectedMonth={selectedMonth}
            summary={summary}
            expenses={expenseByCategory}
            transactions={monthTransactions}
            exportReport={exportReport}
          />
        )}
        {activeTab === "Settings" && <Settings transactions={transactions} />}
      </ScrollView>

      <View style={styles.tabs}>
        {tabs.map((tab) => (
          <Pressable key={tab} style={[styles.tab, activeTab === tab && styles.activeTab]} onPress={() => setActiveTab(tab)}>
            <Text style={[styles.tabText, activeTab === tab && styles.activeTabText]}>{tab}</Text>
          </Pressable>
        ))}
      </View>

      <TransactionEditor
        visible={editorOpen}
        transaction={editing}
        onChange={setEditing}
        onCancel={() => {
          setEditorOpen(false);
          setEditing(null);
        }}
        onSave={saveTransaction}
      />
    </SafeAreaView>
  );
}

function Dashboard({ selectedMonth, setSelectedMonth, summary, expenses, transactions }) {
  return (
    <View>
      <MonthControl selectedMonth={selectedMonth} setSelectedMonth={setSelectedMonth} />
      <View style={styles.summaryGrid}>
        <SummaryCard label="Income" value={summary.income} tone="good" />
        <SummaryCard label="Expenses" value={summary.expense} tone="warn" />
        <SummaryCard label="Balance" value={summary.balance} tone="neutral" />
      </View>
      <View style={styles.panel}>
        <Text style={styles.sectionTitle}>Spending by category</Text>
        <DonutChart data={expenses} />
      </View>
      <View style={styles.panel}>
        <Text style={styles.sectionTitle}>Recent activity</Text>
        {transactions.slice(0, 4).map((item) => (
          <TransactionRow key={item.id} item={item} compact />
        ))}
      </View>
    </View>
  );
}

function Transactions({ transactions, onEdit, onDelete, selectedMonth, setSelectedMonth }) {
  return (
    <View>
      <MonthControl selectedMonth={selectedMonth} setSelectedMonth={setSelectedMonth} />
      <FlatList
        scrollEnabled={false}
        data={transactions}
        keyExtractor={(item) => item.id}
        ListEmptyComponent={<Text style={styles.empty}>No transactions for this month.</Text>}
        renderItem={({ item }) => <TransactionRow item={item} onEdit={onEdit} onDelete={onDelete} />}
      />
    </View>
  );
}

function Scan({ scanImage, ocrText, setOcrText, pickReceipt, createFromScan }) {
  return (
    <View>
      <View style={styles.panel}>
        <Text style={styles.sectionTitle}>Bill scanner</Text>
        <Pressable style={styles.scanBox} onPress={pickReceipt}>
          {scanImage ? <Image source={{ uri: scanImage }} style={styles.scanImage} /> : <Text style={styles.scanText}>Tap to select a receipt image</Text>}
        </Pressable>
        <TextInput
          value={ocrText}
          onChangeText={setOcrText}
          multiline
          style={[styles.input, styles.textArea]}
          placeholder="OCR text appears here"
        />
        <Pressable style={styles.actionButton} onPress={createFromScan}>
          <Text style={styles.actionButtonText}>Create expense from scan</Text>
        </Pressable>
      </View>
    </View>
  );
}

function Reports({ selectedMonth, summary, expenses, transactions, exportReport }) {
  return (
    <View>
      <View style={styles.panel}>
        <Text style={styles.sectionTitle}>{currentMonthLabel(selectedMonth)} report</Text>
        <SummaryCard label="Net balance" value={summary.balance} tone="neutral" wide />
        <BarChart data={expenses} />
        <Pressable style={styles.actionButton} onPress={exportReport}>
          <Text style={styles.actionButtonText}>Export PDF report</Text>
        </Pressable>
        <Text style={styles.smallText}>{transactions.length} transactions included</Text>
      </View>
    </View>
  );
}

function Settings({ transactions }) {
  const backup = JSON.stringify({ exportedAt: new Date().toISOString(), transactions }, null, 2);
  return (
    <View style={styles.panel}>
      <Text style={styles.sectionTitle}>Secure backup</Text>
      <Text style={styles.bodyText}>
        Local data is stored on device. The payload below is ready to send to a cloud API such as Firebase, Supabase, or a private backend.
      </Text>
      <TextInput value={backup} editable={false} multiline style={[styles.input, styles.backupBox]} />
    </View>
  );
}

function SummaryCard({ label, value, tone, wide }) {
  return (
    <View style={[styles.summaryCard, wide && styles.wideCard]}>
      <Text style={styles.cardLabel}>{label}</Text>
      <Text style={[styles.cardValue, styles[tone]]}>{formatCurrency(value)}</Text>
    </View>
  );
}

function MonthControl({ selectedMonth, setSelectedMonth }) {
  function shiftMonth(step) {
    const [year, month] = selectedMonth.split("-").map(Number);
    const next = new Date(year, month - 1 + step, 1);
    setSelectedMonth(monthKey(isoDate(next)));
  }

  return (
    <View style={styles.monthControl}>
      <Pressable style={styles.iconButton} onPress={() => shiftMonth(-1)}>
        <Text style={styles.iconButtonText}>‹</Text>
      </Pressable>
      <Text style={styles.monthLabel}>{currentMonthLabel(selectedMonth)}</Text>
      <Pressable style={styles.iconButton} onPress={() => shiftMonth(1)}>
        <Text style={styles.iconButtonText}>›</Text>
      </Pressable>
    </View>
  );
}

function TransactionRow({ item, onEdit, onDelete, compact }) {
  const category = getCategory(item.category);
  return (
    <View style={styles.transactionRow}>
      <View style={[styles.categoryDot, { backgroundColor: category.color }]} />
      <View style={styles.transactionMain}>
        <Text style={styles.transactionTitle}>{item.title}</Text>
        <Text style={styles.transactionMeta}>{item.category} · {item.date}</Text>
      </View>
      <Text style={[styles.transactionAmount, item.type === "income" ? styles.good : styles.warn]}>
        {item.type === "income" ? "+" : "-"}{formatCurrency(item.amount)}
      </Text>
      {!compact && (
        <View style={styles.rowActions}>
          <Pressable onPress={() => onEdit(item)}><Text style={styles.linkText}>Edit</Text></Pressable>
          <Pressable onPress={() => onDelete(item.id)}><Text style={styles.deleteText}>Delete</Text></Pressable>
        </View>
      )}
    </View>
  );
}

function DonutChart({ data }) {
  const total = data.reduce((sum, item) => sum + item.value, 0);
  const radius = 58;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  if (!total) return <Text style={styles.empty}>Add expenses to see the chart.</Text>;

  return (
    <View style={styles.chartRow}>
      <Svg width={150} height={150} viewBox="0 0 150 150">
        <G rotation="-90" origin="75, 75">
          {data.map((item) => {
            const length = (item.value / total) * circumference;
            const strokeDasharray = `${length} ${circumference - length}`;
            const strokeDashoffset = -offset;
            offset += length;
            return (
              <Circle
                key={item.name}
                cx="75"
                cy="75"
                r={radius}
                stroke={item.color}
                strokeWidth="24"
                fill="transparent"
                strokeDasharray={strokeDasharray}
                strokeDashoffset={strokeDashoffset}
              />
            );
          })}
        </G>
      </Svg>
      <View style={styles.legend}>
        {data.map((item) => (
          <View key={item.name} style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: item.color }]} />
            <Text style={styles.legendText}>{item.name}</Text>
            <Text style={styles.legendValue}>{formatCurrency(item.value)}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function BarChart({ data }) {
  const max = Math.max(...data.map((item) => item.value), 1);
  if (!data.length) return <Text style={styles.empty}>No expense data to chart.</Text>;
  return (
    <View style={styles.barWrap}>
      {data.map((item) => (
        <View key={item.name} style={styles.barRow}>
          <Text style={styles.barLabel}>{item.name}</Text>
          <View style={styles.barTrack}>
            <View style={[styles.barFill, { width: `${(item.value / max) * 100}%`, backgroundColor: item.color }]} />
          </View>
          <Text style={styles.barValue}>{formatCurrency(item.value)}</Text>
        </View>
      ))}
    </View>
  );
}

function TransactionEditor({ visible, transaction, onChange, onCancel, onSave }) {
  if (!transaction) return null;
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet">
      <SafeAreaView style={styles.modalShell}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.modalShell}>
          <ScrollView contentContainerStyle={styles.modalContent}>
            <Text style={styles.title}>{transaction.id ? "Edit transaction" : "New transaction"}</Text>
            <Segmented
              options={["expense", "income"]}
              value={transaction.type}
              onChange={(type) => onChange({ ...transaction, type, category: type === "income" ? "Salary" : "Food" })}
            />
            <TextInput style={styles.input} placeholder="Title" value={transaction.title} onChangeText={(title) => onChange({ ...transaction, title })} />
            <TextInput
              style={styles.input}
              placeholder="Amount"
              keyboardType="decimal-pad"
              value={String(transaction.amount)}
              onChangeText={(amount) => onChange({ ...transaction, amount })}
            />
            <TextInput style={styles.input} placeholder="YYYY-MM-DD" value={transaction.date} onChangeText={(date) => onChange({ ...transaction, date })} />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.categoryScroller}>
              {categories.map((category) => (
                <Pressable
                  key={category.name}
                  style={[styles.categoryChip, transaction.category === category.name && { borderColor: category.color, backgroundColor: "#FFFFFF" }]}
                  onPress={() => onChange({ ...transaction, category: category.name })}
                >
                  <View style={[styles.legendDot, { backgroundColor: category.color }]} />
                  <Text style={styles.categoryChipText}>{category.name}</Text>
                </Pressable>
              ))}
            </ScrollView>
            <TextInput
              style={[styles.input, styles.textArea]}
              placeholder="Note"
              value={transaction.note}
              multiline
              onChangeText={(note) => onChange({ ...transaction, note })}
            />
            <View style={styles.modalActions}>
              <Pressable style={styles.secondaryButton} onPress={onCancel}>
                <Text style={styles.secondaryButtonText}>Cancel</Text>
              </Pressable>
              <Pressable style={styles.actionButton} onPress={() => onSave(transaction)}>
                <Text style={styles.actionButtonText}>Save</Text>
              </Pressable>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

function Segmented({ options, value, onChange }) {
  return (
    <View style={styles.segmented}>
      {options.map((option) => (
        <Pressable key={option} style={[styles.segment, value === option && styles.activeSegment]} onPress={() => onChange(option)}>
          <Text style={[styles.segmentText, value === option && styles.activeSegmentText]}>{option}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  shell: {
    flex: 1,
    backgroundColor: "#F7F5EF"
  },
  header: {
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between"
  },
  eyebrow: {
    color: "#6E6A61",
    fontSize: 12,
    textTransform: "uppercase",
    fontWeight: "700"
  },
  title: {
    color: "#1F2421",
    fontSize: 26,
    fontWeight: "800"
  },
  content: {
    flex: 1,
    paddingHorizontal: 16
  },
  primaryIconButton: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: "#1F2421",
    alignItems: "center",
    justifyContent: "center"
  },
  primaryIconText: {
    color: "#FFFFFF",
    fontSize: 28,
    lineHeight: 30
  },
  monthControl: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 14
  },
  iconButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center"
  },
  iconButtonText: {
    fontSize: 28,
    color: "#1F2421"
  },
  monthLabel: {
    fontWeight: "800",
    fontSize: 16,
    color: "#1F2421"
  },
  summaryGrid: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 14
  },
  summaryCard: {
    flex: 1,
    backgroundColor: "#FFFFFF",
    borderRadius: 8,
    padding: 12,
    minHeight: 84,
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#E8E1D4"
  },
  wideCard: {
    marginBottom: 16
  },
  cardLabel: {
    fontSize: 12,
    color: "#6E6A61",
    fontWeight: "700"
  },
  cardValue: {
    fontSize: 17,
    fontWeight: "900",
    marginTop: 8
  },
  good: {
    color: "#2E8B57"
  },
  warn: {
    color: "#C44D36"
  },
  neutral: {
    color: "#1F2421"
  },
  panel: {
    backgroundColor: "#FFFFFF",
    borderRadius: 8,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: "#E8E1D4"
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: "900",
    color: "#1F2421",
    marginBottom: 12
  },
  chartRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10
  },
  legend: {
    flex: 1,
    gap: 8
  },
  legendItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7
  },
  legendDot: {
    width: 10,
    height: 10,
    borderRadius: 5
  },
  legendText: {
    flex: 1,
    color: "#403D38",
    fontWeight: "700"
  },
  legendValue: {
    color: "#1F2421",
    fontWeight: "800",
    fontSize: 12
  },
  transactionRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderRadius: 8,
    padding: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: "#E8E1D4"
  },
  categoryDot: {
    width: 12,
    height: 42,
    borderRadius: 6,
    marginRight: 10
  },
  transactionMain: {
    flex: 1
  },
  transactionTitle: {
    color: "#1F2421",
    fontWeight: "900",
    fontSize: 15
  },
  transactionMeta: {
    color: "#6E6A61",
    fontSize: 12,
    marginTop: 3
  },
  transactionAmount: {
    fontWeight: "900",
    fontSize: 13
  },
  rowActions: {
    marginLeft: 10,
    gap: 5,
    alignItems: "flex-end"
  },
  linkText: {
    color: "#1B8A8F",
    fontWeight: "800",
    fontSize: 12
  },
  deleteText: {
    color: "#C44D36",
    fontWeight: "800",
    fontSize: 12
  },
  scanBox: {
    height: 180,
    borderRadius: 8,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "#B8AA95",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FBFAF7",
    overflow: "hidden",
    marginBottom: 12
  },
  scanImage: {
    width: "100%",
    height: "100%"
  },
  scanText: {
    color: "#6E6A61",
    fontWeight: "800"
  },
  input: {
    backgroundColor: "#FBFAF7",
    borderWidth: 1,
    borderColor: "#E8E1D4",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 12,
    color: "#1F2421",
    marginBottom: 12
  },
  textArea: {
    minHeight: 110,
    textAlignVertical: "top"
  },
  actionButton: {
    backgroundColor: "#1F2421",
    borderRadius: 8,
    paddingVertical: 13,
    paddingHorizontal: 16,
    alignItems: "center",
    justifyContent: "center"
  },
  actionButtonText: {
    color: "#FFFFFF",
    fontWeight: "900"
  },
  secondaryButton: {
    borderRadius: 8,
    paddingVertical: 13,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: "#B8AA95",
    alignItems: "center",
    flex: 1
  },
  secondaryButtonText: {
    color: "#1F2421",
    fontWeight: "900"
  },
  smallText: {
    color: "#6E6A61",
    marginTop: 10,
    textAlign: "center"
  },
  bodyText: {
    color: "#403D38",
    lineHeight: 21,
    marginBottom: 12
  },
  backupBox: {
    minHeight: 260,
    fontSize: 11,
    textAlignVertical: "top"
  },
  barWrap: {
    gap: 10,
    marginBottom: 16
  },
  barRow: {
    gap: 5
  },
  barLabel: {
    color: "#403D38",
    fontWeight: "800"
  },
  barTrack: {
    height: 12,
    borderRadius: 6,
    backgroundColor: "#ECE5D8",
    overflow: "hidden"
  },
  barFill: {
    height: "100%",
    borderRadius: 6
  },
  barValue: {
    color: "#6E6A61",
    fontSize: 12,
    fontWeight: "700"
  },
  tabs: {
    flexDirection: "row",
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 8,
    paddingVertical: 9,
    borderTopWidth: 1,
    borderTopColor: "#E8E1D4"
  },
  tab: {
    flex: 1,
    minHeight: 42,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 8
  },
  activeTab: {
    backgroundColor: "#1F2421"
  },
  tabText: {
    color: "#6E6A61",
    fontSize: 11,
    fontWeight: "900"
  },
  activeTabText: {
    color: "#FFFFFF"
  },
  modalShell: {
    flex: 1,
    backgroundColor: "#F7F5EF"
  },
  modalContent: {
    padding: 20
  },
  segmented: {
    flexDirection: "row",
    backgroundColor: "#E8E1D4",
    borderRadius: 8,
    padding: 4,
    marginBottom: 12
  },
  segment: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 6,
    alignItems: "center"
  },
  activeSegment: {
    backgroundColor: "#FFFFFF"
  },
  segmentText: {
    color: "#6E6A61",
    fontWeight: "900",
    textTransform: "capitalize"
  },
  activeSegmentText: {
    color: "#1F2421"
  },
  categoryScroller: {
    marginBottom: 12
  },
  categoryChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderColor: "#E8E1D4",
    borderRadius: 8,
    paddingVertical: 9,
    paddingHorizontal: 11,
    marginRight: 8,
    backgroundColor: "#FBFAF7"
  },
  categoryChipText: {
    color: "#1F2421",
    fontWeight: "800"
  },
  modalActions: {
    flexDirection: "row",
    gap: 10
  },
  empty: {
    color: "#6E6A61",
    textAlign: "center",
    paddingVertical: 18,
    fontWeight: "700"
  }
});
